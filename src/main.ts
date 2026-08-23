import {Notice, Plugin, SettingsTab} from "obsidian";
import type {Composed, Func, Mode} from "./util";
import {
	DACSettings,
	DACSettingsTab,
	DEFAULT_SETTINGS,
	type PersistedBisectSession
} from "./settings";
import {
	Modes,
	compose,
	getSnippetItems,
	makeArray,
	queryText,
	removeSetupDebugNotice,
	simpleCalc
} from "./util";
import {around} from "monkey-around";
import tinycolor from "tinycolor2";

const CSS_DELAY = 200;

/** Plugin IDs that must never be disabled by any bulk-disable or bisect operation. */
const PROTECTED_IDS = new Set(["obsidian-divide-and-conquer", "hot-reload"]);

interface DACCommand {
	id: string;
	method: keyof divideAndConquer;
	name: string;
}

interface DACButton {
	id: keyof divideAndConquer;
	tooltip: string;
}

interface NameNID {
	name: string;
	id: string;
	author?: string;
	description?: string;
}

type BulkToggleModeState = "enable" | "disable" | null;

interface BisectSession {
	isRunning: boolean;
	/** Which direction the bisect is running: "disable" narrows enabled plugins
	 * (disables more), "enable" narrows disabled plugins (enables more). */
	direction: BulkToggleModeState;
	candidates: Set<string>;
	enabledUnderTest: Set<string>;
	culpritId: string | undefined;
	enabledBeforeBisect: Set<string> | undefined;
}

const pluginCommands: DACCommand[] = [
	{
		id: "plugin-enable-all",
		method: "enableAll",
		name: "Plugin Enable All - enable every installed plugin (including excluded)"
	},
	{
		id: "plugin-enable-all-except-excluded",
		method: "enableAllExceptExcluded",
		name: "Plugin Enable All Except Excluded - enable every installed plugin " +
			"respecting the exclusion list"
	},
	{
		id: "plugin-disable-all",
		method: "disableAll",
		name: "Plugin Disable All - disable every installed plugin (including excluded)"
	},
	{
		id: "plugin-disable-all-except-excluded",
		method: "disableAllExceptExcluded",
		name: "Plugin Disable All Except Excluded - disable every installed plugin " +
			"respecting the exclusion list"
	},
	{
		id: "plugin-start-bisect",
		method: "startBisect",
		name: "Plugin Bisect Start (Disable) - begin troubleshooting by disabling " +
			"half your plugins"
	},
	{
		id: "plugin-start-bisect-reverse",
		method: "startBisectReverse",
		name: "Plugin Bisect Start (Enable) - begin troubleshooting by enabling " +
			"half your disabled plugins"
	},
	{
		id: "plugin-answer-yes",
		method: "answerYes",
		name: "Plugin Bisect Yes - issue still happens with the currently enabled plugins"
	},
	{
		id: "plugin-answer-no",
		method: "answerNo",
		name: "Plugin Bisect No - issue does not happen with the currently enabled plugins"
	},
];

const snippetCommands: DACCommand[] = [
	{
		id: "snippet-enable-all",
		method: "enableAll",
		name: "Snippet Enable All - enable every installed CSS snippet (including excluded)"
	},
	{
		id: "snippet-enable-all-except-excluded",
		method: "enableAllExceptExcluded",
		name: "Snippet Enable All Except Excluded - enable every CSS snippet respecting " +
			"the exclusion list"
	},
	{
		id: "snippet-disable-all",
		method: "disableAll",
		name: "Snippet Disable All - disable every installed CSS snippet (including " +
			"excluded)"
	},
	{
		id: "snippet-disable-all-except-excluded",
		method: "disableAllExceptExcluded",
		name: "Snippet Disable All Except Excluded - disable every CSS snippet respecting " +
			"the exclusion list"
	},
	{
		id: "snippet-start-bisect",
		method: "startBisect",
		name: "Snippet Bisect Start (Disable) - begin troubleshooting by disabling " +
			"half your CSS snippets"
	},
	{
		id: "snippet-start-bisect-reverse",
		method: "startBisectReverse",
		name: "Snippet Bisect Start (Enable) - begin troubleshooting by enabling half " +
			"your disabled CSS snippets"
	},
	{
		id: "snippet-answer-yes",
		method: "answerYes",
		name: "Snippet Bisect Yes - issue still happens with the currently enabled CSS snippets"
	},
	{
		id: "snippet-answer-no",
		method: "answerNo",
		name: "Snippet Bisect No - issue does not happen with the currently enabled CSS snippets"
	},
];

const UIButtons: DACButton[] = [
	{id: "enableAllExceptExcluded", tooltip: "Enable All (except excluded)"},
	{id: "enableAll", tooltip: "Enable All"},
	{id: "disableAllExceptExcluded", tooltip: "Disable All (except excluded)"},
	{id: "disableAll", tooltip: "Disable All"},
	{id: "startBisect", tooltip: "Start bisect (disable half)"},
	{id: "startBisectReverse", tooltip: "Start bisect (enable half)"},
	{id: "resetBisect", tooltip: "Reset bisect and restore previous states"},
	{id: "answerYes", tooltip: "Issue still happens"},
	{id: "answerNo", tooltip: "Issue does not happen"},
];

const numberOfTextElements = 1;
const numberOfButtonsAndTextElements = UIButtons.length + numberOfTextElements;

export default class divideAndConquer extends Plugin {
	declare settings: typeof DEFAULT_SETTINGS;
	manifests = this.app.plugins.manifests;
	/**
	 * Used to one-time skip reloading/reinitializing triggered by the user.
	 * @private
	 */
	private skipNextReload = false;
	enabledColor: string | null = null;
	disabledColor: string | null = null;
	getItemEls!: () => Element[];
	getAllItems!: () => Set<NameNID>;
	getEnabledFromObsidian!: () => Set<string>;
	enableItem!: (item: string) => Promise<unknown>;
	disableItem!: (item: string) => Promise<unknown>;
	getFilters!: () => string[];

	private _mode: Mode = "plugins";
	public get mode(): Mode {
		return this._mode;
	}

	private setMode(mode: Mode) {
		this._mode = mode;
	}

	mode2Call: Map<Mode, Composed> = new Map();
	mode2Refresh: Map<Mode, () => void> = new Map();
	mode2Tab: Map<Mode, SettingsTab> = new Map();
	mode2Controls: Map<Mode, HTMLElement[]> = new Map();
	mode2Session: Map<Mode, BisectSession> = new Map();
	private mode2BulkToggleMode: Map<Mode, BulkToggleModeState> = new Map();

	get controls() {
		return this.mode2Controls.get(this.mode) ?? [];
	}

	get tab() {
		return this.mode2Tab.get(this.mode);
	}

	get refreshTab(): (() => void) | undefined {
		return this.mode2Refresh.get(this.mode);
	}

	set refreshTab(f: () => void) {
		this.mode2Refresh.set(this.mode, f);
	}

	override onunload(): void {
		this.saveData().catch(() => {
			throw new Error('Could not save data');
		});
	}

	override async onload() {
		await this.loadData();
		this.addSettingTab(new DACSettingsTab(this.app, this));

		const notice = () => {
			removeSetupDebugNotice();
			const session = this.getSession();
			if (!session.culpritId) {
				return;
			}
			const label = this.mode === "plugins" ? "plugin" : "CSS snippet";
			new Notice(`Possible ${label} culprit: ${this.getDisplayName(session.culpritId)}`);
		};

		this.mode2Call = new Map(Modes.map(mode => [mode, (f: Func) => async () => compose(
			this,
			() => this.setMode(mode),
			f,
			() => this.mode2Refresh.get(this.mode)?.(),
			() => {
				// intended as the compose function is expecting functions that return void, and not Promise<void>
				(() => void this.maybeReloadAfterPluginChanges())();
			},
			() => {
				// todo if the previous step reloads, we don't need to continue here
				// intended as the compose function is expecting functions that return void, and not Promise<void>
				(() => void this.maybeInitializeAfterPluginChanges())();
			},
			notice,
		).bind(this)()]));

		this.mode2Tab = new Map<Mode, SettingsTab>(([
			["plugins", "community-plugins"],
			["snippets", "appearance"],
		] as [Mode, string][]).map(([mode, id]) => [mode, this.getSettingsTab(id) as SettingsTab]));

		Object.assign(this.mode2Tab.get("plugins") as object, {
			heading: "Installed plugins",
			reloadLabel: "Reload plugins",
			reload: () => this.app.plugins.loadManifests(),
		});
		Object.assign(this.mode2Tab.get("snippets") as object, {
			heading: "CSS snippets",
			reloadLabel: "Reload snippets",
			reload: () => this.app.customCss.loadSnippets(),
		});

		for (const [mode, tab] of this.mode2Tab.entries()) {
			this.register(around(tab, {display: this.overrideDisplay.bind(this, mode, tab)}));
		}

		this.getItemEls = () => {
			switch (this.mode) {
				case "plugins": {
					const installedContainer = this.tab?.containerEl.find(".installed-plugins-container");
					return installedContainer ? makeArray(installedContainer.children) : [];
				}
				case "snippets":
					return getSnippetItems(this.tab as SettingsTab);
				default:
					throw new Error(`Unknown mode`);
			}
		};

		this.getAllItems = () => {
			switch (this.mode) {
				case "plugins":
					return new Set(Object.values(this.manifests));
				case "snippets":
					return new Set(this.app.customCss.snippets.map((s) => ({
						name: s,
						id: s
					})));
			}
		};

		this.getEnabledFromObsidian = () => {
			switch (this.mode) {
				case "plugins":
					return this.app.plugins.enabledPlugins;
				case "snippets":
					return new Set(
						this.app.customCss.snippets.filter((snippet) => this.app.customCss.enabledSnippets.has(snippet)),
					);
			}
		};

		this.enableItem = (id: string) => {
			switch (this.mode) {
				case "plugins":
					return this.app.plugins.enablePluginAndSave(id);
				case "snippets":
					return new Promise((resolve) => {
						this.app.customCss.setCssEnabledStatus(id, true);
						window.setTimeout(() => resolve({}), CSS_DELAY);
					});
			}
		};

		this.disableItem = (id: string) => {
			switch (this.mode) {
				case "plugins":
					return this.app.plugins.disablePluginAndSave(id);
				case "snippets":
					return new Promise((resolve) => {
						this.app.customCss.setCssEnabledStatus(id, false);
						window.setTimeout(() => resolve({}), CSS_DELAY);
					});
			}
		};

		this.getFilters = () => {
			switch (this.mode) {
				case "plugins":
					return this.settings.pluginFilterRegexes;
				case "snippets":
					return this.settings.snippetFilterRegexes;
			}
		};

		this.addCommands();
		this.app.workspace.onLayoutReady(() => {
			// activeDocument follows whichever Obsidian window has focus, and not every document
			// it can point at has an .app-container (a popout part-way through setup, for
			// instance). Fall back to the body, which carries the same theme variables.
			const styleSource = activeDocument.getElementsByClassName("app-container").item(0) as HTMLElement | null
				?? activeDocument.body;
			const checkboxColor = styleSource?.getCssPropertyValue?.("--checkbox-color");
			if (!checkboxColor) {
				return;
			}
			this.enabledColor ??= tinycolor(simpleCalc(checkboxColor)).spin(180).toHexString();
			this.disabledColor ??= tinycolor(this.enabledColor).darken(35).toHexString();
		});
	}

	public override async loadData() {
		const loadedData = await super.loadData() as Partial<DACSettings>;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, loadedData);
		this.settings.bisectSessions ??= {};
	}

	public override async saveData() {
		await super.saveData(this.settings);
	}

	private addControls() {
		const heading = this.getControlHeading();
		const legacyControlContainer = this.getControlContainer();
		if (!heading && !legacyControlContainer) {
			return;
		}

		if (!this.mode2Controls.has(this.mode)) {
			const buttons = UIButtons.map((button) => {
				const el = activeDocument.createElement("button");
				el.type = "button";
				el.classList.add("mod-cta");
				el.ariaLabel = button.tooltip;
				el.setText(this.getButtonText(button.id));
				el.onclick = () => this.wrapCall(this.mode, button.id)?.();
				return el;
			});
			this.mode2Controls.set(this.mode, [...buttons, this.createStatusText()]);
		}

		this.updateControlState();

		const [
			enableAllExceptBtn,
			enableAllBtn,
			disableAllExceptBtn,
			disableAllBtn,
			startBtn,
			startReverseBtn,
			...rest
		] = this.controls;

		const statusText = rest.find((control) => control.tagName === "SPAN");
		const remainingControls = rest.filter((control) => control !== statusText);

		const controlsRoot = activeDocument.createElement("div");
		controlsRoot.classList.add("dac-controls-root");

		if (statusText) {
			statusText.classList.add("dac-status-text");
			controlsRoot.appendChild(statusText);
		}

		const buttonsRow = activeDocument.createElement("div");
		buttonsRow.classList.add("dac-controls-buttons");
		// if we're bisecting we add this class to hide/shift elements
		buttonsRow.classList.toggle("dac-bisecting", this.getSession().isRunning);

		const bulkToggleStack = activeDocument.createElement("div");
		bulkToggleStack.classList.add("dac-button-stack");
		bulkToggleStack.appendChild(enableAllExceptBtn);
		bulkToggleStack.appendChild(enableAllBtn);
		bulkToggleStack.appendChild(disableAllExceptBtn);
		bulkToggleStack.appendChild(disableAllBtn);

		buttonsRow.appendChild(bulkToggleStack);

		const startBisectStack = activeDocument.createElement("div");
		startBisectStack.classList.add("dac-button-stack");
		startBisectStack.classList.add("dac-start-bisect-stack");
		startBisectStack.appendChild(startBtn);
		startBisectStack.appendChild(startReverseBtn);

		buttonsRow.appendChild(startBisectStack);
		for (const control of remainingControls) {
			buttonsRow.appendChild(control);
		}

		controlsRoot.appendChild(buttonsRow);
		if (heading?.parentElement) {
			heading.parentElement.insertBefore(controlsRoot, heading.nextSibling);
			return;
		}

		if (legacyControlContainer) {
			legacyControlContainer.appendChild(controlsRoot);
			return;
		}

		const controlContainer = heading?.querySelector(".setting-item-control");
		controlContainer?.appendChild(controlsRoot);
	}

	private addCommands() {
		for (const command of pluginCommands) {
			const callback = this.mode2Call.get("plugins")?.(this[command.method] as Func);
			if (!callback) {
				continue;
			}
			this.addCommand({
				id: command.id,
				name: command.name,
				callback,
			});
		}
		for (const command of snippetCommands) {
			const callback = this.mode2Call.get("snippets")?.(this[command.method] as Func);
			if (!callback) {
				continue;
			}
			this.addCommand({
				id: command.id,
				name: command.name,
				callback,
			});
		}
	}

	public async enableAll() {
		const allItems = this.getAllSortedItems();
		await this.enableItems(allItems.map(item => item.id));
		this.clearSession(this.getSession());
		await this.persistSession();
	}

	public async enableAllExceptExcluded() {
		const included = this.getIncludedSortedItems();
		await this.enableItems(included.map(item => item.id));
		this.clearSession(this.getSession());
		await this.persistSession();
	}

	public async disableAll() {
		const allItems = this.getAllSortedItems();
		await this.disableItems(allItems.map(item => item.id));
		this.clearSession(this.getSession());
		await this.persistSession();
	}

	public async disableAllExceptExcluded() {
		const included = this.getIncludedSortedItems();
		await this.disableItems(included.map(item => item.id));
		this.clearSession(this.getSession());
		await this.persistSession();
	}

	public async resetBisect() {
		const session = this.getSession();
		const enabledBeforeBisect = session.enabledBeforeBisect;

		if (enabledBeforeBisect) {
			const allIds = this.getAllSortedItems().map(item => item.id);
			const toEnable = allIds.filter(id => enabledBeforeBisect.has(id));
			const toDisable = allIds.filter(id => !enabledBeforeBisect.has(id));
			await this.enableItems(toEnable);
			await this.disableItems(toDisable);
		}

		this.clearSession(session);
		await this.persistSession();
	}

	public async startBisect() {
		const includedItems = this.getIncludedSortedItems();
		const enabledBeforeBisect = new Set(this.getEnabledFromObsidian());
		const enabledCandidates = includedItems.filter(item => enabledBeforeBisect.has(item.id));

		if (enabledCandidates.length < 1) {
			new Notice(`No enabled ${this.getPluralLabel()} available for bisect.`);
			return;
		}

		const session = this.getSession();
		session.isRunning = true;
		session.direction = "disable";
		session.culpritId = undefined;
		session.enabledBeforeBisect = enabledBeforeBisect;
		session.candidates = new Set(enabledCandidates.map(item => item.id));
		this.resetBulkToggleModeState(this.mode);
		// Starting bisect from settings should not immediately reload Obsidian.
		this.skipNextReload = true;
		session.enabledUnderTest = new Set(this.takeFirstHalf([...session.candidates]));
		await this.applyTestState(session.candidates, session.enabledUnderTest);
		await this.persistSession();
	}

	public async startBisectReverse() {
		const includedItems = this.getIncludedSortedItems();
		const enabledBeforeBisect = new Set(this.getEnabledFromObsidian());
		const disabledCandidates = includedItems.filter(item => !enabledBeforeBisect.has(item.id));

		if (disabledCandidates.length < 1) {
			new Notice(`No disabled ${this.getPluralLabel()} available for reverse bisect.`);
			return;
		}

		const session = this.getSession();
		session.isRunning = true;
		session.direction = "enable";
		session.culpritId = undefined;
		session.enabledBeforeBisect = enabledBeforeBisect;
		session.candidates = new Set(disabledCandidates.map(item => item.id));
		session.enabledUnderTest = new Set(this.takeFirstHalf([...session.candidates]));
		this.resetBulkToggleModeState(this.mode);
		// Starting bisect from settings should not immediately reload Obsidian.
		this.skipNextReload = true;
		await this.applyTestState(session.candidates, session.enabledUnderTest);
		await this.persistSession();
	}

	public async answerYes() {
		const session = this.getSession();
		if (!session.isRunning) {
			new Notice("Start bisect before answering.");
			return;
		}

		if (session.enabledUnderTest.size < 1) {
			new Notice(`No enabled ${this.getPluralLabel()} to test.`);
			await this.persistSession();
			return;
		}

		if (session.enabledUnderTest.size === 1) {
			session.culpritId = [...session.enabledUnderTest][0];
			session.isRunning = false;
			await this.persistSession();
			return;
		}

		session.candidates = new Set(session.enabledUnderTest);
		session.enabledUnderTest = new Set(this.takeFirstHalf([...session.candidates]));
		await this.applyTestState(session.candidates, session.enabledUnderTest);
		await this.persistSession();
	}

	public async answerNo() {
		const session = this.getSession();
		if (!session.isRunning) {
			new Notice("Start bisect before answering.");
			return;
		}

		const previousCandidates = new Set(session.candidates);
		const remainingCandidates = [...session.candidates].filter(id => !session.enabledUnderTest.has(id));
		if (remainingCandidates.length < 1) {
			this.clearSession(session);
			await this.persistSession();
			new Notice("No alternate group left to test. Bisect stopped.");
			return;
		}

		if (remainingCandidates.length === 1) {
			session.candidates = new Set(remainingCandidates);
			session.enabledUnderTest = new Set(remainingCandidates);
			session.culpritId = remainingCandidates[0];
			session.isRunning = false;
			await this.applyTestState(previousCandidates, session.enabledUnderTest);
			await this.persistSession();
			return;
		}

		session.candidates = new Set(remainingCandidates);
		session.enabledUnderTest = new Set(this.takeFirstHalf(remainingCandidates));
		await this.applyTestState(previousCandidates, session.enabledUnderTest);
		await this.persistSession();
	}

	public getEnabledDisabled() {
		const excluded = [...this.getExcludedItems()];
		const included = [...this.getAllItems()]
			.filter(item => !excluded.some(i => i.id === item.id))
			.sort((a, b) => b.name.localeCompare(a.name))
			.map((item) => item.id);

		return {
			enabled: included.filter(id => this.getEnabledFromObsidian().has(id)),
			disabled: included.filter(id => !this.getEnabledFromObsidian().has(id)),
		};
	}

	public getIncludedItems(mode?: Mode) {
		return this.getExcludedItems(mode, true);
	}

	public getExcludedItems(mode?: Mode, outIncluded: boolean = false) {
		const oldMode = this.mode;
		if (mode) {
			this.setMode(mode);
		}

		const filtered = [...this.getAllItems()].filter(
			(item) => outIncluded !== this.getFilters().some(
				(filter) => item.id.match(new RegExp(filter, "i"))
					|| (this.settings.filterUsingDisplayName && item.name.match(new RegExp(filter, "i")))
					|| (this.settings.filterUsingAuthor && item.author?.match(new RegExp(filter, "i")))
					|| (this.settings.filterUsingDescription && item.description?.match(new RegExp(filter, "i"))),
			),
		);

		if (mode) {
			this.setMode(oldMode);
		}
		return new Set(filtered);
	}

	async enableItems(items: string[] | Set<string>) {
		const list = [...items];
		for (const id of list.reverse()) {
			await this.enableItem(id);
		}
		return list;
	}

	async disableItems(items: string[] | Set<string>) {
		const list = [...items].filter(id => !PROTECTED_IDS.has(id));
		for (const id of list) {
			await this.disableItem(id);
		}
		return list;
	}

	private getSession() {
		if (!this.mode2Session.has(this.mode)) {
			const session = this.deserializeSession(this.settings.bisectSessions?.[this.mode]);
			this.mode2Session.set(this.mode, session);
		}
		return this.mode2Session.get(this.mode) as BisectSession;
	}

	private emptySession(): BisectSession {
		return {
			isRunning: false,
			direction: null,
			candidates: new Set<string>(),
			enabledUnderTest: new Set<string>(),
			culpritId: undefined,
			enabledBeforeBisect: undefined,
		};
	}

	private deserializeSession(session?: PersistedBisectSession): BisectSession {
		if (!session) {
			return this.emptySession();
		}

		// Legacy sessions without an explicit direction field are discarded rather than guessing intent.
		if (session.direction === undefined) {
			return this.emptySession();
		}

		return {
			isRunning: session.isRunning,
			direction: session.direction,
			candidates: new Set(session.candidates ?? []),
			enabledUnderTest: new Set(session.enabledUnderTest ?? []),
			culpritId: session.culpritId,
			enabledBeforeBisect: session.enabledBeforeBisect ? new Set(session.enabledBeforeBisect) : undefined,
		};
	}

	private serializeSession(session: BisectSession): PersistedBisectSession {
		return {
			isRunning: session.isRunning,
			direction: session.direction,
			candidates: [...session.candidates],
			enabledUnderTest: [...session.enabledUnderTest],
			culpritId: session.culpritId,
			enabledBeforeBisect: session.enabledBeforeBisect ? [...session.enabledBeforeBisect] : undefined,
		};
	}

	private isSessionEmpty(session: BisectSession) {
		return !session.isRunning
			&& session.candidates.size < 1
			&& session.enabledUnderTest.size < 1
			&& !session.culpritId
			&& !session.enabledBeforeBisect;
	}

	private async persistSession(mode: Mode = this.mode) {
		const session = this.mode2Session.get(mode);
		if (!session) {
			return;
		}

		const persisted = {...(this.settings.bisectSessions ?? {})};
		if (this.isSessionEmpty(session)) {
			delete persisted[mode];
		} else {
			persisted[mode] = this.serializeSession(session);
		}
		this.settings.bisectSessions = persisted;
		await this.saveData();
	}

	private clearSession(session: BisectSession) {
		session.isRunning = false;
		session.direction = null;
		session.candidates = new Set();
		session.enabledUnderTest = new Set();
		session.culpritId = undefined;
		session.enabledBeforeBisect = undefined;
	}

	private getBulkToggleModeState(mode: Mode): BulkToggleModeState {
		if (!this.mode2BulkToggleMode.has(mode)) {
			this.mode2BulkToggleMode.set(mode, null);
		}
		return this.mode2BulkToggleMode.get(mode)!;
	}

	private resetBulkToggleModeState(mode: Mode) {
		this.mode2BulkToggleMode.set(mode, null);
	}

	private async maybeReloadAfterPluginChanges(consumeSkipToken = true) {
		if (this.mode !== "plugins") {
			return;
		}
		if (consumeSkipToken && this.consumeReloadSkipToken()) {
			return;
		}
		if (!this.settings.reloadAfterPluginChanges) {
			return;
		}
		await this.saveData();
		window.setTimeout(() => this.app.commands.executeCommandById("app:reload"), 2000);
	}

	private async maybeInitializeAfterPluginChanges() {
		if (this.mode !== "plugins") {
			return;
		}
		if (!this.settings.initializeAfterPluginChanges) {
			return;
		}
		await this.app.plugins.initialize();
	}

	/**
	 * To be called when a plugin/snippet manually toggled
	 * @param mode
	 * @private
	 */
	private handleManualItemToggle(mode: Mode) {
		const bulkToggleMode = this.getBulkToggleModeState(mode);

		// Reload and re-initialize are plugins-only concerns: CSS snippets take effect
		// immediately via CSS injection and have no equivalent of app.plugins.initialize().
		if (mode === "plugins") {
			void this.maybeReloadAfterPluginChanges(false);
			void this.maybeInitializeAfterPluginChanges();
		}

		if (bulkToggleMode === null) {
			return;
		}
		this.resetBulkToggleModeState(mode);
		this.updateControlState();
	}

	/**
	 * Whether to skip a reload or not.
	 * skipNextReload changed to false when called.
	 * @private
	 * @return true if should skip, false if should not skip.
	 */
	private consumeReloadSkipToken() {
		if (!this.skipNextReload) {
			return false;
		}
		this.skipNextReload = false;
		return true;
	}

	private getPluralLabel() {
		return this.mode === "plugins" ? "plugins" : "CSS snippets";
	}

	private getSingularLabel() {
		return this.mode === "plugins" ? "plugin" : "CSS snippet";
	}

	private getIncludedSortedItems() {
		return [...this.getIncludedItems()].sort((a, b) => b.name.localeCompare(a.name));
	}

	private getAllSortedItems() {
		return [...this.getAllItems()].sort((a, b) => b.name.localeCompare(a.name));
	}

	private takeFirstHalf(ids: string[]) {
		return ids.slice(0, Math.ceil(ids.length / 2));
	}

	private async applyTestState(candidates: Set<string>, enabledUnderTest: Set<string>) {
		await this.enableItems(enabledUnderTest);
		const toDisable = [...candidates].filter(id => !enabledUnderTest.has(id));
		await this.disableItems(toDisable);
	}

	private getDisplayName(id: string) {
		return this.getAllSortedItems().find(item => item.id === id)?.name ?? id;
	}

	getControlHeading(tab?: SettingsTab) {
		const currentTab = tab ?? this.tab;
		if (!currentTab) {
			return undefined;
		}
		return queryText(currentTab.containerEl, ".setting-item-heading", currentTab.heading);
	}

	getControlContainer(tab?: SettingsTab) {
		return this.getControlHeading(tab)?.querySelector(".setting-item-control");
	}

	getSettingsTab(id: string) {
		return this.app.setting.settingTabs.filter(t => t.id === id).shift() as Partial<SettingsTab>;
	}

	private createStatusText() {
		const span = activeDocument.createElement("span");
		span.className = "setting-item-name";
		return span;
	}

	private getButtonText(id: keyof divideAndConquer) {
		switch (id) {
			case "enableAllExceptExcluded":
				return "Enable Included";
			case "enableAll":
				return "Enable All";
			case "disableAllExceptExcluded":
				return "Disable Included";
			case "disableAll":
				return "Disable All";
			case "startBisect":
				return "Start (disable half)";
			case "startBisectReverse":
				return "Start (enable half)";
			case "resetBisect":
				return "Reset";
			case "answerYes":
				return "Yes";
			case "answerNo":
				return "No";
			default:
				return String(id);
		}
	}

	private getButtonAction(id: keyof divideAndConquer): keyof divideAndConquer {
		if (id === "enableAllExceptExcluded") {
			this.mode2BulkToggleMode.set(this.mode, "enable");
			this.updateControlState();
			return "enableAllExceptExcluded";
		}
		if (id === "enableAll") {
			this.mode2BulkToggleMode.set(this.mode, "enable");
			this.updateControlState();
			return "enableAll";
		}
		if (id === "disableAllExceptExcluded") {
			this.mode2BulkToggleMode.set(this.mode, "disable");
			this.updateControlState();
			return "disableAllExceptExcluded";
		}
		if (id === "disableAll") {
			this.mode2BulkToggleMode.set(this.mode, "disable");
			this.updateControlState();
			return "disableAll";
		}
		return id;
	}

	private updateControlState() {
		const controls = this.controls;
		if (controls.length !== numberOfButtonsAndTextElements) {
			return;
		}
		const [enableAllExceptBtn, enableAllBtn, disableAllExceptBtn, disableAllBtn, startBtn, startReverseBtn, resetBtn, yes, no, text] = controls;

		const session = this.getSession();
		const bulkToggleMode = this.getBulkToggleModeState(this.mode);

		// Show/hide enable button pair based on bulk-toggle mode state
		enableAllExceptBtn.style.display = bulkToggleMode === "enable" ? "none" : "";
		enableAllBtn.style.display = bulkToggleMode === "enable" ? "" : "none";
		enableAllBtn.ariaLabel = `Enable all ${this.getPluralLabel()}, including excluded ones`;
		enableAllExceptBtn.ariaLabel = `Enable all ${this.getPluralLabel()} except those on your exclusion list`;

		// Show/hide disable button pair based on bulk-toggle mode state
		disableAllExceptBtn.style.display = bulkToggleMode === "disable" ? "none" : "";
		disableAllBtn.style.display = bulkToggleMode === "disable" ? "" : "none";
		disableAllBtn.ariaLabel = `Disable all ${this.getPluralLabel()}, including excluded ones (Divide & Conquer and Hot Reload are always kept on)`;
		disableAllExceptBtn.ariaLabel = `Disable all ${this.getPluralLabel()} except those on your exclusion list`;

		// Hide all enable and disable buttons during bisect
		if (session.isRunning) {
			enableAllExceptBtn.setCssStyles({display: "none"});
			enableAllBtn.setCssStyles({display: "none"});
			disableAllExceptBtn.setCssStyles({display: "none"});
			disableAllBtn.setCssStyles({display: "none"});
		}

		startBtn.style.display = session.isRunning ? "none" : "";
		startBtn.ariaLabel = "Start bisect (disable half)";
		startReverseBtn.style.display = session.isRunning ? "none" : "";
		startReverseBtn.ariaLabel = "Start bisect (enable half)";

		resetBtn.style.display = session.isRunning ? "" : "none";
		resetBtn.ariaLabel = "Reset bisect and restore previous states";

		yes.style.display = session.isRunning ? "" : "none";
		yes.ariaLabel = "Yes";
		no.style.display = session.isRunning ? "" : "none";
		no.ariaLabel = "No";

		if (session.culpritId) {
			text.setText(`The ${this.getSingularLabel()} possibly causing issues is: ${this.getDisplayName(session.culpritId)}`);
			return;
		}
		if (!session.isRunning) {
			text.setText(`Click Start (Disable) or Start (Enable) to begin bisecting ${this.getPluralLabel()}.`);
			return;
		}

		text.setText(`The ${this.getPluralLabel()} below are enabled. Are you still having issues?`);
	}

	private overrideDisplay(mode: Mode, tab: SettingsTab, old: (...args: unknown[]) => void) {
		return (function display(this: divideAndConquer, ...args: unknown[]) {
			this.setMode(mode);
			this.refreshTab = () => {
				this.setMode(mode);
				void tab.reload().then(() => {
					old.apply(tab, args);
					this.addControls();
					this.colorizeIgnoredToggles();
					this.attachContainerToggleListener(mode, tab);
				});
			};
			this.refreshTab?.();
		}).bind(this, tab);
	}

	/**
	 * Attach a single delegated click listener on the tab container so that clicking ANY
	 * plugin/snippet toggle resets the bulk-toggle mode state on the bulk-toggle buttons.
	 * Using delegation means the listener survives tab re-renders — we only need to attach
	 * it once per tab (guarded by a data attribute on the container element).
	 */
	private attachContainerToggleListener(mode: Mode, tab: SettingsTab) {
		const container = tab.containerEl;
		if (!container || container.dataset.dacToggleListenerAttached === "true") {
			return;
		}
		container.dataset.dacToggleListenerAttached = "true";
		container.addEventListener("click", (e: Event) => {
			const target = e.target as HTMLElement;
			if (target?.closest(".checkbox-container")) {
				this.handleManualItemToggle(mode);
			}
		});
	}

	private colorizeIgnoredToggles() {
		const name2Toggle = this.createToggleMap(this.getItemEls());
		const included = new Set([...(this.getIncludedItems())].map(m => m.name));

		for (const [name, toggle] of name2Toggle) {
			if (!included.has(name)) {
				const colorToggle = () => {
					if (toggle.classList.contains("is-enabled")) {
						toggle.style.backgroundColor = this.enabledColor ?? "";
					} else {
						toggle.style.backgroundColor = this.disabledColor ?? "";
					}
				};
				colorToggle();
				toggle.addEventListener("click", colorToggle);
			}
		}
	}

	private createToggleMap(items: Element[]) {
		const name2Toggle = new Map<string, HTMLDivElement>();
		for (let i = 0; i < items.length; i++) {
			const child = items[i];
			const name = (child.querySelector(".setting-item-name") as HTMLDivElement)?.innerText;
			const toggle = child.querySelector(".setting-item-control")?.querySelector(".checkbox-container") as HTMLDivElement;
			if (name && toggle) {
				name2Toggle.set(name, toggle);
			}
		}
		return name2Toggle;
	}

	private wrapCall(mode: Mode, key: keyof divideAndConquer) {
		return this.mode2Call.get(mode)?.(this[this.getButtonAction(key)] as Func);
	}
}

