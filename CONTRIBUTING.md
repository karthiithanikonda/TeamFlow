# Contributing

1. Create a branch from `main`, for example `fix/board-order`.
2. Prepare your computer with the [development guide](DEVELOPMENT_GUIDE.md).
3. Keep a change small and give it tests. A change to permissions also needs a test for someone who must be refused.
4. Run `npm run lint`, `npm run typecheck` and `npm test`.
5. After changing API routes run `npm run docs:api`.
6. Open a pull request that says what changes for the user and how you checked it.

Write commit messages as a short instruction, such as "Show overdue tasks first".

Never commit `.env` files, passwords, keys or real customer data.
