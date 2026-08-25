import {expect} from "@wdio/globals";
import {
	TEST_PLUGINS,
	bisectCulprit,
	bisectIsRunning,
	expectEnabledPlugins,
	expectEnabledSnippets,
	resetDac,
	runDacCommand,
} from "./helpers.js";

// The plugin walks its items in reverse-name order, so the four fixtures are
// bisected as [gamma, delta] then [beta, alpha]. These expectations are written
// in the order the helpers report enabled items (alphabetical).
const FIRST_HALF = ["dac-test-delta", "dac-test-gamma"];

describe("bisecting", function() {
	beforeEach(async function() {
		await resetDac();
	});

	it("halves the enabled plugins on each step until a culprit is left", async function() {
		await runDacCommand("plugin-start-bisect");
		expect(await bisectIsRunning("plugins")).toBe(true);
		await expectEnabledPlugins(FIRST_HALF);

		// "Still happens" narrows to the half that is currently enabled.
		await runDacCommand("plugin-answer-yes");
		await expectEnabledPlugins(["dac-test-gamma"]);

		await runDacCommand("plugin-answer-yes");
		expect(await bisectIsRunning("plugins")).toBe(false);
		expect(await bisectCulprit("plugins")).toBe("dac-test-gamma");
	});

	it("narrows to the other half when the issue does not happen", async function() {
		await runDacCommand("plugin-start-bisect");
		await expectEnabledPlugins(FIRST_HALF);

		await runDacCommand("plugin-answer-no");
		await expectEnabledPlugins(["dac-test-beta"]);

		await runDacCommand("plugin-answer-no");
		await expectEnabledPlugins(["dac-test-alpha"]);
		expect(await bisectIsRunning("plugins")).toBe(false);
		expect(await bisectCulprit("plugins")).toBe("dac-test-alpha");
	});

	it("bisects in reverse, enabling half of what is disabled", async function() {
		await runDacCommand("plugin-disable-all-except-excluded");
		await expectEnabledPlugins([]);

		await runDacCommand("plugin-start-bisect-reverse");
		expect(await bisectIsRunning("plugins")).toBe(true);
		await expectEnabledPlugins(FIRST_HALF);
	});

	it("puts the plugins back the way they were when the bisect is reset", async function() {
		await runDacCommand("plugin-start-bisect");
		await expectEnabledPlugins(FIRST_HALF);

		await resetDac();
		await expectEnabledPlugins([...TEST_PLUGINS]);
		expect(await bisectIsRunning("plugins")).toBe(false);
	});

	it("bisects CSS snippets the same way", async function() {
		await runDacCommand("snippet-start-bisect");
		await expectEnabledSnippets(FIRST_HALF);

		await runDacCommand("snippet-answer-no");
		await expectEnabledSnippets(["dac-test-beta"]);

		await runDacCommand("snippet-answer-no");
		expect(await bisectCulprit("snippets")).toBe("dac-test-alpha");
	});

	it("does not sweep excluded plugins into the bisect", async function() {
		await resetDac({plugins: ["dac-test-gamma", "dac-test-delta"]});

		// Only alpha and beta are candidates, so the first half is beta alone -
		// and the two excluded plugins are left enabled throughout.
		await runDacCommand("plugin-start-bisect");
		await expectEnabledPlugins(["dac-test-beta", "dac-test-delta", "dac-test-gamma"]);
	});
});
