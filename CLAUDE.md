# Uptime Monitor

## Project Overview
Build a full-stack website uptime monitoring application.

The application must:
- Allow users to add websites for monitoring.
- Periodically check website availability.
- Record website status and response times.
- Calculate uptime percentages.
- Maintain outage history with start time, end time, and duration.
- Send Slack alerts when websites go down and recover.
- Run using Docker Compose.

## Technology Stack
- Frontend: React with Vite
- Backend: Node.js with Express
- Database: PostgreSQL
- ORM: Prisma
- Background worker: Node.js with node-cron
- Notifications: Slack Incoming Webhooks
- Containerization: Docker and Docker Compose

## Development Guidelines
- Maintain a clean, modular project structure.
- Write readable and maintainable code.
- Use environment variables for configuration and secrets.
- Never commit credentials or .env files.
- Validate inputs and handle errors.
- Explain important implementation decisions.
- Avoid unnecessary dependencies.
- Use JavaScript only (`.js` for server code, `.jsx` for React components); do not add TypeScript files.
- Do not modify unrelated files.

## Git Guidelines
- Use feature branches for new features.
- Follow Conventional Commits.
- Test changes before committing.
- Never commit secrets.

## Working Instructions
- Inspect the existing code before making changes.
- Explain the implementation plan before significant changes.
- Implement features incrementally.
- Explain important files and code after implementation.
- Ask before destructive operations.