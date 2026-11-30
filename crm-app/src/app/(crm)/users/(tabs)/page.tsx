import type { Metadata } from "next";

import { requireAuthContext } from "@/lib/auth/auth-context";
import type { PageSearchParams } from "@/types/search-params";
import { paginationUsersSchema } from "@/validators/users";

import { SectionHeading } from "../../../components/page-header";
import { UsersListTab } from "../components/users-all-users-tab";

export const metadata: Metadata = { title: "Users · Streaming CRM" };

export default async function UsersPage({ searchParams }: { searchParams: PageSearchParams }) {
  const context = await requireAuthContext();
  context.requirePermission("users.view");
  const params = paginationUsersSchema.parse(await searchParams);
  const canManage = context.hasPermission("users.manage");

  return (
    <section aria-labelledby="users-list-heading" className="flex flex-col gap-6">
      <SectionHeading
        id="users-list-heading"
        title="Everyone with an account"
        description="Every staff member who has signed in, approved or not."
      />
      <UsersListTab {...params} currentUserId={context.user.userId} canManage={canManage} />
    </section>
  );
}
