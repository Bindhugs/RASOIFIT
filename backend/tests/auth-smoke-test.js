import "./test-env-guard.js";
import db from "../database/db.js";
import crypto from "node:crypto";

const email = `test-${crypto.randomUUID()}@example.com`;
const password = `TestPass@12345`;

const baseUrl = `${process.env.RASOIFIT_TEST_API_BASE_URL}/auth`;

async function testAuthentication() {
  let userId;

  try {
    // Test registration
    const register = await fetch(`${baseUrl}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const registerData = await register.json();

    if (register.status !== 201) {
      throw new Error("Registration test failed: " + JSON.stringify(registerData));
    }

    userId = registerData.user.id;
    console.log("PASS: User registration");

    // Verify password is hashed
    const user = db.prepare(
      "SELECT password_hash FROM users WHERE id = ?"
    ).get(userId);

    if (!user || user.password_hash === password) {
      throw new Error("Password hashing verification failed");
    }

    console.log("PASS: Password hashing");

    // Test login
    const login = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    const loginData = await login.json();
    if (
      login.status !== 200 ||
      typeof loginData.token !== "string" ||
      loginData.token.split(".").length !== 3 ||
      loginData.user.email !== email
    ) {
      throw new Error("Login test failed");
    }

    console.log("PASS: User login");

    // Test incorrect password
    const wrongLogin = await fetch(`${baseUrl}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password: "WrongPassword123" }),
    });

    const wrongLoginData = await wrongLogin.json();
    if (wrongLogin.status !== 401 || wrongLoginData.success !== false || !wrongLoginData.message) {
      throw new Error("Incorrect password test failed");
    }

    console.log("PASS: Incorrect password rejection");

    // Test duplicate registration
    const duplicate = await fetch(`${baseUrl}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (duplicate.status !== 409) {
      throw new Error("Duplicate registration test failed");
    }

    console.log("PASS: Duplicate registration rejection");

    console.log("\nAll authentication tests passed!");

  } finally {
    if (userId) {
      db.prepare("DELETE FROM users WHERE id = ?").run(userId);
      console.log("Temporary test account cleaned up.");
    }

    db.close();
  }
}

testAuthentication().catch(error => {
  console.error("TEST FAILED:", error.message);
  process.exitCode = 1;
});