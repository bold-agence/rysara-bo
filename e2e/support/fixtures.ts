/**
 * Test Playwright du back-office : chaque page de chaque contexte est surveillée, et le test
 * échoue en fin de parcours si la politique de sécurité du contenu (CSP, posée par
 * e2e/support/static-server.mjs comme en production) a bloqué quelque chose ou si une erreur
 * JavaScript n'a pas été attrapée. `watch(context)` étend la surveillance à un contexte créé par le
 * test (deuxième navigateur).
 */
import { BrowserContext, test as base, expect } from '@playwright/test';

export interface PageProblems {
  readonly cspViolations: string[];
  readonly pageErrors: string[];
}

export async function watchContext(context: BrowserContext, problems: PageProblems): Promise<void> {
  await context.exposeBinding('__ryCspViolation', (_source, violation: string) => {
    problems.cspViolations.push(violation);
  });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { __ryCspViolation: (violation: string) => void }).__ryCspViolation(
        `${event.violatedDirective} ${event.blockedURI || 'inline'}`,
      );
    });
  });
  const listen = (page: import('@playwright/test').Page) =>
    page.on('pageerror', (error) => problems.pageErrors.push(error.message));
  context.pages().forEach(listen);
  context.on('page', listen);
}

export const test = base.extend<{
  problems: PageProblems;
  watch: (context: BrowserContext) => Promise<void>;
}>({
  problems: [
    async ({ context }, use) => {
      const problems: PageProblems = { cspViolations: [], pageErrors: [] };
      await watchContext(context, problems);
      await use(problems);
      expect(problems.cspViolations, 'CSP violations').toEqual([]);
      expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
    },
    { auto: true },
  ],
  watch: async ({ problems }, use) => {
    await use((context) => watchContext(context, problems));
  },
});

export { expect };
