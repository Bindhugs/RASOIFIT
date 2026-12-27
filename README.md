# RASOIFIT 

RASOIFIT is a personalized nutrition and food-analysis web application for students and everyday users.

It helps users create personalized diet plans based on their dietary preferences, health goals, allergies, available ingredients, and food choices.

## Features

- Registration, login, logout and JWT session persistence
- Password reset with hashed, expiring, single-use tokens and rate limiting
- Personalized profiles with dietary preferences, allergies, health goals and living mode
- Separate family-member dietary information and restrictions
- Ingredient-aware Indian recipe recommendations using planner input and saved inventory
- Meal budgets, preparation estimates, missing ingredients and nutritional estimates
- Saved meal plans and meal-history tracking
- USDA FoodData Central nutrition search, serving conversion and meal totals
- Gemini food identification followed by user-confirmed USDA nutrition lookup
- Searchable healthy Indian food swaps filtered by profile preferences
- Green Vegetarian/Vegan, red Non-vegetarian and yellow Eggetarian color themes
- English, Kannada, Hindi, Tamil and Telugu language support
- Responsive landing page, dashboard and application layouts

## Main Limitations

- Gemini identifies candidate foods only. Users can edit the list and confirm it;
  nutrition is then calculated from individually selected USDA records and portions.
- Nutrition Analysis uses USDA FoodData Central records and portion weights when
  available. Results are estimates for the selected record, preparation and serving.
- The Indian Food Composition Tables are not bundled: their publication says
  electronic storage or reproduction in a product requires written permission
  from the National Institute of Nutrition.
- Password-reset email delivery requires SMTP configuration. Without valid SMTP
  environment variables, reset requests return a configuration error and do not
  claim that an email was sent.
- Without `ASSISTANT_API_KEY`, the Food Assistant uses its disclosed local rule-based fallback. With credentials, it can call the configured Gemini-compatible AI endpoint; provider access is still subject to key, quota and network availability.

## Tech Stack

**Frontend**
- React
- Vite
- CSS

**Backend**
- Node.js
- Express.js
- SQLite

**Authentication**
- JWT
- bcrypt

## Requirements

Install the following before running the project:

- Node.js
- npm
- Git

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/Bindhugs/RASOIFIT.git
cd RASOIFIT
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a local `.env` file from the example:

```bash
cp .env.example .env
```

Set `JWT_SECRET` to a long, private random value. The backend also supports:

| Variable | Purpose |
|---|---|
| `PORT` | Backend port; defaults to `3000` |
| `APP_BASE_URL` | Frontend URL used in password-reset links |
| `SMTP_HOST` | SMTP server hostname |
| `SMTP_PORT` | SMTP server port |
| `SMTP_SECURE` | `true` for implicit TLS, otherwise `false` |
| `SMTP_USER` / `SMTP_PASS` | Optional SMTP credentials |
| `MAIL_FROM` | Sender address |
| `FDC_API_KEY` | Backend-only USDA FoodData Central API key for named-food analysis |
| `FDC_API_URL` | Optional FoodData Central API base URL; defaults to the official API |
| `ASSISTANT_API_KEY` | Optional backend-only key for external Food Assistant AI; falls back to the existing `VISION_API_KEY` |
| `ASSISTANT_MODEL` | Optional assistant model name; falls back to `VISION_MODEL`, then `gemini-3.5-flash-lite` |
| `ASSISTANT_API_URL` | Optional OpenAI-compatible chat endpoint; falls back to `VISION_API_URL`, then Google's Gemini endpoint |
| `VITE_API_BASE_URL` | Optional frontend API base URL for a separately hosted backend; leave blank to use Vite's `/api` proxy |

For local development, `APP_BASE_URL=http://localhost:5173` is allowed. Production
password-reset links should use an HTTPS URL. A mail configuration is active only
when the host, port, sender and application URL are valid and SMTP credentials are
either both absent or both present.

Do not upload your `.env` file to GitHub.

### 4. Start the backend

Open a terminal in the project folder:

```bash
npm run server
```

Backend runs at:

`http://localhost:3000`

### 5. Start the frontend

Open another terminal in the project folder:

```bash
npm run dev
```

Frontend runs at:

`http://localhost:5173`

Keep both terminals running while using the application.

Each computer that runs the backend needs its own local `.env` file. For USDA
nutrition, obtain a FoodData Central API key and set `FDC_API_KEY` in that
backend's `.env`; the key is never sent to the browser. For external Food
Assistant answers, the existing `VISION_API_KEY`, `VISION_MODEL` and
`VISION_API_URL` can be reused; alternatively set the assistant-specific
`ASSISTANT_API_KEY`, `ASSISTANT_MODEL` and `ASSISTANT_API_URL`. These variables are backend-only. If the frontend
and backend run on different hosts, set `VITE_API_BASE_URL` to the backend's
public API origin (for example, `https://api.example.com/api`) before building
the frontend. Do not put USDA, Gemini, assistant, or JWT secrets in a `VITE_*`
variable or commit them.

On Windows PowerShell, create the environment file with:

```powershell
Copy-Item .env.example .env
```

Then edit `.env`, restart the backend, and confirm its health endpoint responds
at `/api/health`. A successful local connection does not guarantee that an
external USDA or AI provider is reachable from another computer's network.

## Database

RASOIFIT uses SQLite.

The database is initialized automatically by the backend when it starts.

## Available Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start frontend |
| `npm run server` | Start backend |
| `npm run build` | Build frontend |
| `npm run lint` | Check code quality |
| `npm run test:backend` | Run backend tests |

Backend tests run serially against a fresh temporary SQLite database under the
operating system's temporary directory. The test runner refuses to use the
development database and removes only the temporary directory it created after
closing test processes and database connections. Run the suite with
`npm run test:backend`; individual test scripts intentionally require the
runner-provided environment.

## Project Structure

```text
RASOIFIT/
├── backend/
│   ├── controllers/
│   ├── algorithms/
│   ├── database/
│   ├── middleware/
│   ├── routes/
│   ├── services/
│   └── tests/
├── public/
├── src/
│   ├── assets/
│   └── services/
├── .env.example
├── package.json
└── README.md
```

## Food Photo Identification and Nutrition Lookup

The Nutrition page accepts JPEG, PNG and WebP images up to 5 MB. It sends the
photo to Gemini for food identification only. Users can edit, remove or add food
names, then choose USDA records and portions before nutrition is calculated.
An unavailable USDA match does not block other confirmed foods.
Configure `VISION_MODEL=gemini-3.5-flash-lite`, `VISION_API_KEY`, and
`VISION_API_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`
in the backend environment. Keep the API key out of frontend environment
variables. Restart the backend after changing configuration. Without valid
configuration, photo analysis reports an error. Named-food analysis searches
USDA FoodData Central. Set `FDC_API_KEY` in the backend `.env` file; it is never
sent to frontend code. USDA FoodData Central is public-domain CC0 data and its
API key is free. Search is restricted to Foundation, SR Legacy and FNDDS records,
and results preserve each record's source and data type. Source serving weights
are used when present. Otherwise, the user enters grams; the app does not assume
a generic bowl or plate weight. Missing source nutrients remain unavailable
instead of being changed to zero. Without the key or provider access, named-food
analysis returns a configuration or provider error and does not fabricate a result.

Photo identification and inferred visible ingredients can be inaccurate. Hidden
ingredients cannot be confirmed from a photo. Users should confirm ingredients
directly for allergies and medical dietary requirements.

## Demonstration Guide

1. Start the backend and frontend in separate terminals.
2. Register a temporary account.
3. Complete My profile with dietary type, allergies and a living arrangement.
4. Open Food planner and enter ingredients to match recipes.
5. Change meal type, budget or the planner-specific dietary preference, then find meals.
6. Save a meal or add it to meal history.
7. Open Nutrition to analyze a food photo with the configured vision service.
8. Switch language in Settings and refresh the page to verify persistence.
9. Log out and log back in to verify account data and language persistence.
