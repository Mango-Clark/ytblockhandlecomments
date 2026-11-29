declare const __dirname: string;

declare const require: {
	(id: string): any;
	main?: any;
};

declare const module: {
	exports: any;
};

declare const process: {
	argv: string[];
	env: Record<string, string | undefined>;
	execPath: string;
	pid: number;
	exit(code?: number): never;
};

declare module 'node:child_process' {
	export function execFileSync(
	file: string,
	args: string[],
	options?: { cwd?: string; encoding?: string; stdio?: string; env?: Record<string, string | undefined> }
	): string;
}

declare module 'node:fs' {
	type DirectoryEntry = {
		name: string;
		isDirectory(): boolean;
	};
	const fs: {
		existsSync(path: string): boolean;
		mkdirSync(path: string): void;
		rmdirSync(path: string): void;
		readFileSync(path: string, encoding: string): string;
		readdirSync(path: string, options: { withFileTypes: true }): DirectoryEntry[];
		writeFileSync(path: string, data: string, encoding: string): void;
		renameSync(oldPath: string, newPath: string): void;
		rmSync(path: string, options?: { force?: boolean }): void;
	};
	export default fs;
}

declare module 'node:path' {
	const path: {
		posix: {
			dirname(value: string): string;
			relative(from: string, to: string): string;
		};
		dirname(value: string): string;
		join(...parts: string[]): string;
		relative(from: string, to: string): string;
		resolve(...parts: string[]): string;
	};
	export default path;
}

declare module 'node:vm' {
	const vm: {
		createContext(contextObject: any): any;
		runInContext(code: string, contextifiedObject: any, options?: { filename?: string }): any;
	};
	export default vm;
}

declare module 'node:test' {
	type TestFn = (name: string, fn: () => void | Promise<void>) => void;
	const test: TestFn;
	export default test;
}

declare module 'node:assert/strict' {
	const assert: {
		equal(actual: any, expected: any, message?: string): void;
		deepEqual(actual: any, expected: any, message?: string): void;
		ok(value: any, message?: string): void;
		match(value: string, regexp: RegExp, message?: string): void;
		doesNotMatch(value: string, regexp: RegExp, message?: string): void;
		doesNotThrow(fn: () => unknown, message?: string): void;
		throws(fn: () => unknown, expected?: RegExp): void;
		rejects(promise: Promise<unknown>, expected?: RegExp | ((error: any) => boolean)): Promise<void>;
	};
	export default assert;
}
