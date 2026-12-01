import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { pool, q } from "./db";

export const auth = betterAuth({
  database: pool(),
  emailAndPassword: { enabled: true, minPasswordLength: 10 },
  databaseHooks: {
    user: {
      create: {
        // Every new sign-up gets its own workspace and an owner seat.
        after: async (user) => {
          const [ws] = await q<{ id: string }>(
            "insert into workspaces (name) values ($1) returning id",
            [user.name ? `${user.name}'s business` : "My business"],
          );
          await q(
            "insert into members (workspace_id, auth_user_id, email, full_name, role) values ($1,$2,$3,$4,'owner')",
            [ws.id, user.id, user.email, user.name ?? null],
          );
        },
      },
    },
  },
  plugins: [nextCookies()],
});
