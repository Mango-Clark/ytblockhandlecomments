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
	cwd(): string;
	exit(code?: number): never;
};

declare module 'node:child_process' {
	export function execFileSync(
	file: string,
	args: string[],
		options?: { cwd?: string; encoding?: string; stdio?: string | string[]; env?: Record<string, string | undefined>; input?: string }
	): string;
	export function spawnSync(file: string, args: string[], options?: { cwd?: string; encoding?: string; timeout?: number }): { status: number | null; stdout: string; stderr: string };
}

declare module 'node:fs' {
	type DirectoryEntry = {
		name: string;
		isDirectory(): boolean;
	};
	const fs: {
		existsSync(path: string): boolean;
		mkdirSync(path: string, options?: { recursive?: boolean }): void;
		mkdtempSync(prefix: string): string;
		copyFileSync(source: string, destination: string): void;
		appendFileSync(path: string, data: string): void;
		chmodSync(path: string, mode: number): void;
		symlinkSync(target: string, path: string, type?: string): void;
		rmdirSync(path: string): void;
		readFileSync(path: string | number, encoding: string): string;
		readdirSync(path: string, options: { withFileTypes: true }): DirectoryEntry[];
		writeFileSync(path: string, data: string, encoding?: string | { flag: string }): void;
		renameSync(oldPath: string, newPath: string): void;
		rmSync(path: string, options?: { force?: boolean; recursive?: boolean }): void;
	};
	export default fs;
}

declare module 'node:os' {
	const os: { tmpdir(): string };
	export default os;
}

declare module 'node:path' {
	const path: {
		posix: {
			dirname(value: string): string;
			relative(from: string, to: string): string;
		};
		dirname(value: string): string;
		basename(value: string): string;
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
		notEqual(actual: any, expected: any, message?: string): void;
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
