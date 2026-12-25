import "./test-env-guard.js";
import { randomUUID } from "node:crypto";
import db from "../database/db.js";

const apiBaseUrl = process.env.RASOIFIT_TEST_API_BASE_URL;
const email = `profile-test-${randomUUID()}@example.com`;
const password = "TestPass@12345";

let userId;

async function runTests() {
  try {
    // Test 1: Profile access without login
    const unauthorized = await fetch(`${apiBaseUrl}/profile`);

    if (unauthorized.status !== 401) {
      throw new Error("Unauthorized access test failed.");
    }

    console.log("PASS: Profile access requires authentication");

    const unauthorizedDietUpdate = await fetch(`${apiBaseUrl}/profile/dietary-type`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dietaryType: "Vegan" }),
    });
    if (unauthorizedDietUpdate.status !== 401) {
      throw new Error("Unauthenticated dietary preference update was not rejected.");
    }

    // Test 2: Register temporary user
    const registerResponse = await fetch(
      `${apiBaseUrl}/auth/register`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      }
    );

    const registerData = await registerResponse.json();

    if (!registerResponse.ok) {
      throw new Error(registerData.message);
    }

    userId = registerData.user.id;
    let token = registerData.token;

    console.log("PASS: Temporary user registered");

    // Test 3: Save profile
    const saveResponse = await fetch(
      `${apiBaseUrl}/profile`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          displayName: "Test User",
          age: 21,
          dietaryType: "Vegetarian",
          livingArrangement: "Hostel",
          monthlyBudget: 3000,
          healthGoal: "Healthy eating",
          allergies: ["Peanuts"],
          preferences: ["High protein"],
        }),
      }
    );

    const saveData = await saveResponse.json();

    if (!saveResponse.ok) {
      throw new Error(saveData.message);
    }

    console.log("PASS: Profile saved successfully");

    // Test 4: Retrieve profile
    const getResponse = await fetch(
      `${apiBaseUrl}/profile`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const getData = await getResponse.json();

    if (
      !getResponse.ok ||
      getData.profile.display_name !== "Test User" ||
      !getData.profile.allergies.includes("Peanuts") ||
      getData.profile.living_mode !== "Single mode"
    ) {
      throw new Error("Profile retrieval test failed.");
    }

    console.log("PASS: Existing profile payload remains compatible");

    // Saving a profile without the legacy preferences field must preserve its existing data.
    const saveWithoutPreferencesResponse = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        displayName: "Test User",
        age: 21,
        dietaryType: "Vegetarian",
        livingArrangement: "Hostel",
        monthlyBudget: 3000,
        healthGoal: "Healthy eating",
        allergies: ["Peanuts"],
      }),
    });
    if (!saveWithoutPreferencesResponse.ok) {
      const saveWithoutPreferencesData = await saveWithoutPreferencesResponse.json();
      throw new Error(saveWithoutPreferencesData.message);
    }

    const preservedPreferences = await fetch(`${apiBaseUrl}/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json());
    if (!preservedPreferences.profile.preferences.includes("High protein")) {
      throw new Error(`Saving a profile without preferences removed previously saved data: ${JSON.stringify(preservedPreferences.profile.preferences)}.`);
    }
    console.log("PASS: Legacy dietary preference data is preserved when omitted");

    // Test 5: Save distinct family member details
    const familyProfile = {
      displayName: "Test User",
      age: 21,
      dietaryType: "Vegetarian",
      livingArrangement: "Home",
      livingMode: "Family mode",
      monthlyBudget: 3000,
      healthGoal: "Healthy eating",
      allergies: ["Peanuts"],
      preferences: ["Vegetarian", "High protein"],
      familyMembers: [
        {
          name: "Asha Test",
          age: 42,
          dietaryType: "Vegetarian",
          allergies: ["Peanuts"],
          restrictions: ["Low sodium"],
        },
        {
          name: "Ravi Test",
          age: 14,
          dietaryType: "Non-vegetarian",
          allergies: ["Dairy"],
          restrictions: ["Lactose-free"],
        },
      ],
    };
    const familySaveResponse = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(familyProfile),
    });
    const familySaveData = await familySaveResponse.json();
    if (!familySaveResponse.ok) throw new Error(familySaveData.message);

    const familyResponse = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const familyData = await familyResponse.json();
    if (
      !familyResponse.ok ||
      familyData.members.length !== 2 ||
      familyData.members[0].allergies[0] !== "Peanuts" ||
      familyData.members[0].restrictions[0] !== "Low sodium" ||
      familyData.members[1].allergies[0] !== "Dairy" ||
      familyData.members[1].restrictions[0] !== "Lactose-free"
    ) {
      throw new Error("Independent family detail persistence test failed.");
    }

    const invalidFamilyApiResponse = await fetch(`${apiBaseUrl}/app/family`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Missing age",
        dietaryType: "Vegetarian",
        allergies: [],
        restrictions: [],
      }),
    });
    if (invalidFamilyApiResponse.status !== 400) {
      throw new Error("Family endpoint accepted a member without a required age.");
    }

    const familyApiAddResponse = await fetch(`${apiBaseUrl}/app/family`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        name: "Family API Test",
        age: 8,
        dietaryType: "Vegan",
        allergies: ["Sesame"],
        restrictions: ["No added salt"],
      }),
    });
    if (!familyApiAddResponse.ok) throw new Error("Family endpoint could not save valid member details.");
    const familyApiList = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json());
    const familyApiMember = familyApiList.members.find(member => member.name === "Family API Test");
    if (
      !familyApiMember ||
      familyApiMember.age !== 8 ||
      familyApiMember.allergies[0] !== "Sesame" ||
      familyApiMember.restrictions[0] !== "No added salt"
    ) {
      throw new Error("Family endpoint did not preserve member-specific details.");
    }
    await fetch(`${apiBaseUrl}/app/family/${familyApiMember.id}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });

    const singleModeSaveResponse = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...familyProfile,
        livingMode: "Single mode",
        familyMembers: undefined,
      }),
    });
    const singleModeSaveData = await singleModeSaveResponse.json();
    const clearedFamilyResponse = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const clearedFamilyData = await clearedFamilyResponse.json();
    if (
      !singleModeSaveResponse.ok ||
      !clearedFamilyResponse.ok ||
      clearedFamilyData.members.length !== 0
    ) {
      throw new Error(singleModeSaveData.message || "Switching to single mode did not clear stale family details.");
    }

    const familyAgainResponse = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...familyProfile,
        familyMembers: familyData.members.map(member => ({
          name: member.name,
          age: member.age,
          dietaryType: member.dietary_type,
          allergies: member.allergies,
          restrictions: member.restrictions,
        })),
      }),
    });
    if (!familyAgainResponse.ok) {
      const familyAgainData = await familyAgainResponse.json();
      throw new Error(familyAgainData.message);
    }
    const familyAgainMembers = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json()).then(data => data.members);

    const removeMemberResponse = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...familyProfile,
        familyMembers: [{
          id: familyAgainMembers[0].id,
          name: familyAgainMembers[0].name,
          age: familyAgainMembers[0].age,
          dietaryType: familyAgainMembers[0].dietary_type,
          allergies: familyAgainMembers[0].allergies,
          restrictions: familyAgainMembers[0].restrictions,
        }],
      }),
    });
    const removedMemberList = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json());
    if (!removeMemberResponse.ok || removedMemberList.members.length !== 1) {
      throw new Error("Removing a family member did not update saved details.");
    }

    const restoreMembersResponse = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...familyProfile,
        familyMembers: [
          {
            id: familyAgainMembers[0].id,
            name: familyAgainMembers[0].name,
            age: familyAgainMembers[0].age,
            dietaryType: familyAgainMembers[0].dietary_type,
            allergies: familyAgainMembers[0].allergies,
            restrictions: familyAgainMembers[0].restrictions,
          },
          {
            name: familyData.members[1].name,
            age: familyData.members[1].age,
            dietaryType: familyData.members[1].dietary_type,
            allergies: familyData.members[1].allergies,
            restrictions: familyData.members[1].restrictions,
          },
        ],
      }),
    });
    if (!restoreMembersResponse.ok) {
      const restoreMembersData = await restoreMembersResponse.json();
      throw new Error(restoreMembersData.message);
    }

    const invalidDietUpdate = await fetch(`${apiBaseUrl}/profile/dietary-type`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dietaryType: "Jain" }),
    });
    if (invalidDietUpdate.status !== 400) {
      throw new Error("Dietary preference endpoint accepted an unsupported value.");
    }

    const dietaryUpdate = await fetch(`${apiBaseUrl}/profile/dietary-type`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ dietaryType: "Vegan" }),
    });
    if (!dietaryUpdate.ok) {
      const dietaryUpdateData = await dietaryUpdate.json();
      throw new Error(dietaryUpdateData.message);
    }

    const profileAfterDietUpdate = await fetch(`${apiBaseUrl}/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json());
    const familyAfterDietUpdate = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json());
    if (
      profileAfterDietUpdate.profile.dietary_type !== "Vegan" ||
      !profileAfterDietUpdate.profile.allergies.includes("Peanuts") ||
      !profileAfterDietUpdate.profile.preferences.includes("High protein") ||
      familyAfterDietUpdate.members.length !== 2
    ) {
      throw new Error("Dietary preference update changed unrelated profile or family data.");
    }

    const invalidFamilyResponse = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...familyProfile,
        familyMembers: [{ name: "Missing age", dietaryType: "Vegetarian", allergies: [], restrictions: [] }],
      }),
    });
    if (invalidFamilyResponse.status !== 400) {
      throw new Error("Invalid family detail validation test failed.");
    }

    // Test 6: Family details remain available with a freshly issued login token
    const loginResponse = await fetch(`${apiBaseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const loginData = await loginResponse.json();
    if (!loginResponse.ok) throw new Error(loginData.message);
    token = loginData.token;

    const reloginFamilyResponse = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const reloginFamilyData = await reloginFamilyResponse.json();
    const profileAfterRelogin = await fetch(`${apiBaseUrl}/profile`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json());
    if (
      !reloginFamilyResponse.ok ||
      reloginFamilyData.members.length !== 2 ||
      reloginFamilyData.members[1].name !== "Ravi Test" ||
      profileAfterRelogin.profile.living_mode !== "Family mode" ||
      profileAfterRelogin.profile.dietary_type !== "Vegan"
    ) {
      throw new Error("Saved family or dietary preference data was not available after relogin.");
    }

    const singleModeSave = await fetch(`${apiBaseUrl}/profile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...familyProfile,
        livingMode: "Single mode",
      }),
    });
    if (!singleModeSave.ok) {
      const singleModeData = await singleModeSave.json();
      throw new Error(singleModeData.message);
    }
    const singleModeFamily = await fetch(`${apiBaseUrl}/app/family`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then(response => response.json());
    if (singleModeFamily.members.length !== 0) {
      throw new Error("Switching to single mode did not remove stale family records.");
    }

    console.log("PASS: Family details remain separate after save and relogin");
    console.log("PASS: Switching to single mode clears stale family records");
    console.log("PASS: Global dietary preference saves without replacing profile or family data");
    console.log("\nAll profile tests passed!");

  } catch (error) {
    console.error("\nTEST FAILED:", error.message);
    process.exitCode = 1;

  } finally {
    if (userId) {
      db.prepare("DELETE FROM users WHERE id = ?").run(userId);
      console.log("Temporary test account cleaned up.");
    }

    db.close();
  }
}

runTests();