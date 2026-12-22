import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import divideAndConquer from "../src/main";
import { DEFAULT_SETTINGS } from "../src/settings";
import { Modes } from "../src/util";

// From the project root, which is where vitest runs - `import.meta.url` is not a
// file URL under happy-dom.
const E2E_SPEC_DIR = join(process.cwd(), "tests", "e2e", "specs");

/**
 * Every command id the end-to-end suite actually invokes.
 *
 * Read out of the spec sources rather than imported: the E2E specs run under
 * WebdriverIO against a real Obsidian, so vitest cannot load them.
 */
function commandsExercisedByE2E(): Set<string> {
	const ids = new Set<string>();

	for (const file of readdirSync(E2E_SPEC_DIR).filter((name) => name.endsWith(".e2e.ts"))) {
		const source = readFileSync(join(E2E_SPEC_DIR, file), "utf8");
		for (const [, id] of source.matchAll(/runDacCommand\("([^"]+)"\)/g)) {
			ids.add(id);
		}
	}

	return ids;
}

function createPluginForCommands() {
	const enabledSet = new Set<string>();
	const fakeApp = {
		plugins: {
			manifests: {},
			enabledPlugins: enabledSet,
			enablePluginAndSave: vi.fn(),
			disablePluginAndSave: vi.fn(),
			requestSaveConfig: vi.fn(),
			initialize: vi.fn(),
			loadManifests: vi.fn(),
		},
		customCss: {
			snippets: [] as string[],
			enabledSnippets: new Set<string>(),
			setCssEnabledStatus: vi.fn(),
			loadSnippets: vi.fn(),
		},
		commands: { executeCommandById: vi.fn() },
		workspace: { onLayoutReady: vi.fn() },
		setting: { settingTabs: [] },
	};

	const plugin = new divideAndConquer(fakeApp as any, {} as any);
	plugin.settings = { ...DEFAULT_SETTINGS };
	plugin.saveData = vi.fn(async () => {});
	(plugin as any)._mode = "plugins";
	plugin.getAllItems = () => new Set();
	plugin.getEnabledFromObsidian = () => enabledSet;
	plugin.enableItem = vi.fn(async () => {});
	plugin.disableItem = vi.fn(async () => {});
	plugin.getFilters = () => [];

	// Set up mode2Call the same way onload does, but with a simple passthrough
	plugin.mode2Call = new Map(
		Modes.map((mode) => [mode, (f: any) => async () => f.call(plugin)]),
	);

	(plugin as any).addCommands();
	return plugin;
}

describe("Command Registration", () => {
	it("registers exactly 18 commands (9 plugin + 9 snippet)", () => {
		const plugin = createPluginForCommands();
		expect((plugin as any).registeredCommands).toHaveLength(18);
	});

	it("all registered command IDs are unique", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		expect(new Set(ids).size).toBe(18);
	});

	it("plugin commands use the plugin- prefix", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands
			.filter((c: any) => c.name.startsWith("Plugin"))
			.map((c: any) => c.id);
		expect(ids).toHaveLength(9);
		ids.forEach((id) => expect(id.startsWith("plugin-")).toBe(true));
	});

	it("snippet commands use the snippet- prefix", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands
			.filter((c: any) => c.name.startsWith("Snippet"))
			.map((c: any) => c.id);
		expect(ids).toHaveLength(9);
		ids.forEach((id) => expect(id.startsWith("snippet-")).toBe(true));
	});

	it("every registered command has a callback function", () => {
		const plugin = createPluginForCommands();
		(plugin as any).registeredCommands.forEach((c: any) => {
			expect(typeof c.callback).toBe("function");
		});
	});

	it("plugin commands are registered before snippet commands", () => {
		const plugin = createPluginForCommands();
		const commands: any[] = (plugin as any).registeredCommands;
		const firstPluginIndex = commands.findIndex((c) => c.id.startsWith("plugin-"));
		const lastPluginIndex = commands.findLastIndex((c) => c.id.startsWith("plugin-"));
		const firstSnippetIndex = commands.findIndex((c) => c.id.startsWith("snippet-"));
		const lastSnippetIndex = commands.findLastIndex((c) => c.id.startsWith("snippet-"));
		expect(firstPluginIndex).toBe(0);
		expect(lastPluginIndex).toBe(8);
		expect(firstSnippetIndex).toBe(9);
		expect(lastSnippetIndex).toBe(17);
	});

	it("all new bulk-toggle plugin command IDs are registered", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		expect(ids).toContain("plugin-enable-all");
		expect(ids).toContain("plugin-enable-all-except-excluded");
		expect(ids).toContain("plugin-disable-all");
		expect(ids).toContain("plugin-disable-all-except-excluded");
	});

	it("all new bulk-toggle snippet command IDs are registered", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		expect(ids).toContain("snippet-enable-all");
		expect(ids).toContain("snippet-enable-all-except-excluded");
		expect(ids).toContain("snippet-disable-all");
		expect(ids).toContain("snippet-disable-all-except-excluded");
	});

	it("both bisect direction commands are registered for plugins", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		expect(ids).toContain("plugin-start-bisect");
		expect(ids).toContain("plugin-start-bisect-reverse");
	});

	it("both bisect direction commands are registered for snippets", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		expect(ids).toContain("snippet-start-bisect");
		expect(ids).toContain("snippet-start-bisect-reverse");
	});

	it("a bisect reset command is registered for plugins and for snippets", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		expect(ids).toContain("plugin-reset-bisect");
		expect(ids).toContain("snippet-reset-bisect");
	});

	/**
	 * Unit tests prove a command is registered and wired to the right method;
	 * only the E2E suite proves it does the right thing to a real vault. This is
	 * the ratchet that stops a command from being added with neither.
	 */
	it("every registered command is exercised somewhere in the end-to-end suite", () => {
		const plugin = createPluginForCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		const exercised = commandsExercisedByE2E();

		expect(ids.filter((id) => !exercised.has(id))).toEqual([]);
	});

	it("the end-to-end suite does not invoke commands that no longer exist", () => {
		const plugin = createPluginForCommands();
		const ids = new Set<string>((plugin as any).registeredCommands.map((c: any) => c.id));

		expect([...commandsExercisedByE2E()].filter((id) => !ids.has(id))).toEqual([]);
	});

	it("re-calling addCommands still produces 18 unique IDs (no mutation side-effects)", () => {
		const plugin = createPluginForCommands();
		// clear and re-register
		(plugin as any).registeredCommands = [];
		(plugin as any).addCommands();
		const ids: string[] = (plugin as any).registeredCommands.map((c: any) => c.id);
		expect(ids).toHaveLength(18);
		expect(new Set(ids).size).toBe(18);
	});
});


