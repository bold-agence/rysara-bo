/** Les trois tailles d'écran des captures : téléphone, tablette, ordinateur. */
export const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  tablet: { width: 768, height: 1024 },
  desktop: { width: 1440, height: 900 },
} as const;

export type ViewportName = keyof typeof VIEWPORTS;

/** Les deux sources comparées : le template de référence et le back-office Angular. */
export type Source = 'template' | 'bo';
