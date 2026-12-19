/** @type {import('jest').Config} */
module.exports = {
	preset: 'ts-jest',
	testEnvironment: 'node',
	testMatch: ['<rootDir>/nodes/**/__tests__/**/*.test.ts', '<rootDir>/credentials/**/__tests__/**/*.test.ts'],
};
