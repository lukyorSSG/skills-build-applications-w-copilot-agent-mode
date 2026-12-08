# OctoFit Tracker architecture

OctoFit Tracker is a three-tier application for a school fitness program. The starter code includes API contracts and intentionally incomplete implementation points so you can use GitHub Copilot agent mode in a test-driven loop.

![Three-tier OctoFit architecture](../.github/images/octofit-architecture.svg)

## Tier boundaries

- **Presentation tier**: React 19, Vite, React Router, Bootstrap, and a shared API client in `octofit-tracker/frontend/src`.
- **Logic tier**: Express and TypeScript routes/services in `octofit-tracker/backend/src` expose `/api/*` behavior on port `8000`.
- **Data tier**: Mongoose models and seed data in `octofit-tracker/backend/src/models` and `src/scripts/seed.ts` persist to MongoDB on port `27017`.

## Ports and environment rules

- MongoDB: `27017`
- Express API: `8000`
- Vite frontend: `5173`
- The browser calls relative `/api` paths. Vite proxies them to `http://localhost:8000`, so the unauthenticated API port stays private in Codespaces. `VITE_API_BASE_URL` can override the base URL.

## API contract

| Capability | Method and path | Expected behavior |
| --- | --- | --- |
| Activity tracking | `GET /api/activities`, `POST /api/activities` | List and create valid activity records. POST accepts `userId`, `teamId`, `type`, and `minutes`; `userId` and `teamId` must be well-formed IDs for an existing user and team; otherwise respond with a deliberate 4xx (never a 500 from a cast error). A created activity stores the submitted `user`, `team`, `type`, and `minutes` plus computed `points` and `occurredAt`. |
| Teams | `GET /api/teams`, `POST /api/teams` | List and create teams with members. Created and listed teams keep the submitted `name` and `mascot`. Reject a team without a name with `400`. |
| Leaderboard | `GET /api/leaderboard` | Return teams ordered by the sum of their activity points, highest first. Each entry has `teamName`, `totalPoints`, and a 1-based `rank`. |
| Workout suggestions | `GET /api/workouts/suggestions/:userEmail` | Recommend workouts from recent activity patterns for the matching seeded user's email address. The first suggestion's `focus` matches that user's goal or recent activity, with a `reason` explaining why. An email with no matching user returns a deliberate 4xx (for example, `404`). |

## Implementation decisions

- Presentation tier decision: Use React 19 route components for activities, teams, leaderboard, and workouts. Fetch through `src/api/client.ts`, keeping URL construction and fetch behavior shared. Render accessible loading, success, empty, and error states in the presentation components.
- Logic tier decision: Define Express routes under `/api/*` and put capability behavior in explicit backend services. Validate request IDs and required fields before data access, return deliberate 4xx responses for bad input or missing records, and translate data-tier results into the API response shapes.
- Data tier decision: Define required Mongoose fields and defaults in the shared User, Team, Activity, and Workout schemas. Seed stable demo records with upserts, preserve unrelated records, and reconcile existing demo team memberships without clearing collections.
- Activity tracking approach: Validate `userId` and `teamId` as ObjectIds and verify both records exist before creating an activity. Compute positive points from the submitted minutes, set `occurredAt` when the record is created, and expose the API's `user` and `team` values as string IDs.
- Team management approach: Require a team name and mascot at the model and API boundaries, default members to an empty array, and persist submitted members as ObjectIds. Return both created and listed teams with their name, mascot, and member IDs.
- Leaderboard approach: Aggregate activity points by team, sum the points for each team, sort descending, and assign consecutive 1-based ranks. Use stable team names in the response.
- Workout suggestions approach: Find the user by decoded email and use their fitness goal plus recent activity types to choose matching workouts. First return a workout whose focus matches the goal or recent pattern and include a reason describing that match; return `404` for an unknown email.

## Test plan

- Data-tier command: `npm run test:data --prefix octofit-tracker/backend`
  - Passes only after the Mongoose schemas and idempotent seed behavior satisfy every data contract.
  - Schema failures identify missing required fields, defaults, references, or seed/update behavior.
- API command: `npm run test:api --prefix octofit-tracker/backend`
  - Passes after the four `/api` capabilities implement valid creation/listing, 4xx input handling, leaderboard ranking, and personalized suggestions.
  - A `501` or cast-error response means the route or validation/lookup behavior is incomplete.
- Frontend command: `npm test --prefix octofit-tracker/frontend`
  - Passes after all routes render API data and expose accessible loading, empty, success, and error states.
  - Missing text or roles indicate that a presentation state or fetch path is not implemented.
- Backend build command: `npm run build --prefix octofit-tracker/backend`
  - Confirms that Express, Mongoose, and route/service TypeScript compile without type errors.
- Frontend build command: `npm run build --prefix octofit-tracker/frontend`
  - Confirms that React components, routing, API types, and Vite bundling compile and build.
- Run the data tests first, then API tests, then frontend tests and both builds. Do not move to the next tier until its contract suite passes.
