import type { StorybookConfig } from '@storybook/react-vite';

/** Components are built here, outside the application: one that renders in isolation cannot secretly depend on
 * a parent's context or a global store. These stories are also the surface for visual regression (Phase 5). */
const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y'],
  framework: { name: '@storybook/react-vite', options: {} },
  core: { disableTelemetry: true },
};

export default config;
