// Where an account lands right after signing in. Platform roles (Super
// Admin and platform staff) go to the Super Admin portal; every school
// role goes to the school portal. Mirrors the role split in middleware.ts.
export function homeForRole(role: string | null | undefined): string {
  return role === "SUPER_ADMIN" || role === "PLATFORM_STAFF" ? "/super-admin/dashboard" : "/app/dashboard";
}
