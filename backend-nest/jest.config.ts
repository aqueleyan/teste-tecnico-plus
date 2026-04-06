import type { Config } from 'jest';

const config: Config = {
  projects: [
    {
      displayName: 'unit',
      preset: 'ts-jest',
      testEnvironment: 'node',
      rootDir: '.',
      moduleNameMapper: {
        '^src/(.*)$': '<rootDir>/src/$1',
      },
      testMatch: ['**/*.spec.ts'],
      testPathIgnorePatterns: ['/node_modules/', '/test/'],
    },
    {
      displayName: 'e2e',
      preset: 'ts-jest',
      testEnvironment: 'node',
      rootDir: '.',
      moduleNameMapper: {
        '^src/(.*)$': '<rootDir>/src/$1',
      },
      testMatch: ['**/test/**/*.e2e-spec.ts'],
      testTimeout: 15000,
    },
  ],
};

export default config;
