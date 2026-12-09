# RASOIFIT 

RASOIFIT is an AI-powered personalized nutrition and diet planning web application.

It helps users create personalized diet plans based on their dietary preferences, health goals, allergies, available ingredients, and food choices.

## Features

- User registration and login
- Personalized user profiles
- Dietary preferences and allergy management
- Individual family member dietary details
- Personalized nutrition and diet planning
- Dashboard for tracking nutrition and progress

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

Create your local `.env` file:

```bash
cp .env.example .env
```

Open `.env` and replace the placeholder JWT secret with a secure random secret.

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

## Project Structure

```text
RASOIFIT/
├── backend/
│   ├── controllers/
│   ├── database/
│   ├── middleware/
│   ├── routes/
│   ├── services/
│   └── tests/
├── public/
├── src/
├── .env.example
├── package.json
└── README.md
```

## Development

This project is under active development.
