export function isAcademicDeanOnlyAccess(permissions: readonly string[] | undefined): boolean {
  if (!permissions) return false;
  // Academic Dean should have at least one academic configuration permission.
  const hasAcademicPermission = permissions.some(p => p.startsWith('academics.'));
  if (!hasAcademicPermission) return false;
  // Ensure no permissions from other portals or admin categories are present.
  const allowed = new Set([
    // Academic related permissions
    'academics.configuration.read',
    'academics.configuration.manage',
    'academics.years.read',
    'academics.years.manage',
    'academics.terms.read',
    'academics.terms.manage',
    'academics.classes.read',
    'academics.classes.manage',
    'academics.streams.read',
    'academics.streams.manage',
    'academics.subjects.read',
    'academics.subjects.manage',
    // Reporting permission that may be granted to deans
    'reports.academics.read',
  ]);
  return permissions.every(p => allowed.has(p));
}
