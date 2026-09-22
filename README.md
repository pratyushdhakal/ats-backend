```
npm install
npm run dev
```

```
open http://localhost:8000
```

Shares the same Postgres DB as the HireFlow Next.js app (port 3000).
Auth is shared via Better Auth on the same tables, so `DATABASE_URL`
and `BETTER_AUTH_SECRET` must match HireFlow's `.env`.
`CORS_ORIGIN` must be the frontend URL (`http://localhost:3000`).
