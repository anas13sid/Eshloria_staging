# Eshloria agent guide

## Database

- Read [the database design](docs/database-design.md) for the intended tables, relationships, and design decisions. It describes the target architecture.
- Read [the SQL migrations](backend/migrations/) and the relevant backend queries for the schema and behavior implemented in this checkout. When a task depends on a specific environment, verify its applied migrations and schema through read-only inspection if access is available.
- Use public UUIDs for app resource references in frontend requests and API responses. Use integer keys for PostgreSQL relationships. The backend validates authentication and checks authorization and ownership before accessing protected resources.
- Ship schema changes as new numbered migrations once an earlier migration has been applied. Account for existing data and update the database design in the same change when table structure, relationships, or behavior change.
