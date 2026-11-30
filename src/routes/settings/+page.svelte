<script lang="ts">
    import Button from '$lib/Components/Button.svelte';
    import { alert } from '$lib/utils/utils';
    import { invalidateAll } from '$app/navigation';
    import type { PageData } from './$types';
    import {onMount} from "svelte";

    let { data }: { data: PageData } = $props();
    let version = $derived(data.version);
    onMount(async () => {
        try {
            version = await window.api.getAppVersion();
        } catch (err) {
            console.error('Failed to load version:', err);
            version = 'Unknown';
        }
    });

    let backupDir = $derived<string>(data.backupDir || '');
    let isProcessing = $state(false);
    let isPublishOpen = $state(false);

    let githubOwner = $state('');
    let githubRepo = $state('');
    let githubBranch = $state('main');
    let githubToken = $state('');
    let sharedSchedulePassword = $state('');
    let rememberGitHubToken = $state(false);
    let githubTokenSaved = $state(false);
    let sharedSchedulePasswordSaved = $state(false);
    let secureStorageAvailable = $state(false);
    let hasLoadedGitHubConfig = $state(false);
    let publishResult = $state('');

    $effect(() => {
        async function loadGitHubConfig() {
            try {
                const result = await window.publicScheduleAPI.getConfig();
                if (result.status !== 'success' || !result.data) {
                    await alert.error('GitHub Settings Error', result.error || 'Could not load GitHub settings.');
                    return;
                }
                githubOwner = result.data.owner;
                githubRepo = result.data.repo;
                githubBranch = result.data.branch;
                githubTokenSaved = result.data.tokenSaved;
                sharedSchedulePasswordSaved = result.data.passwordSaved;
                secureStorageAvailable = result.data.secureStorageAvailable;
                hasLoadedGitHubConfig = true;
            } catch (error) {
                console.error('Failed to load GitHub publishing settings:', error);
                await alert.error('GitHub Settings Error', 'Could not load GitHub publishing settings.');
            }
        }
        void loadGitHubConfig();
    });

    // Sync state if load function data changes (e.g., after invalidateAll)
    $effect(() => {
        backupDir = data.backupDir || '';
    });

    async function handleSelectDirectory() {
        try {
            const res = await window.backupAPI.selectDirectory();
            if (!res) {
                return alert.error('Folder Selection Error', 'No response received');
            }
            if (res.status === 'success' && res.data) {
                backupDir = res.data;
                await invalidateAll();
            } else if (res.status === 'error') {
                await alert.error('Folder Selection Error', res.error || 'Failed to select folder');
            }
        } catch (err) {
            console.error(err);
        }
    }

    async function handleCreateBackup() {
        try {
            isProcessing = true;
            const res = await window.backupAPI.saveBackup();

            if (res.status === 'success' && res.data) {
                await alert.success('Backup Saved', `File written to:\n${res.data}`);
            } else {
                await alert.error('Export Error', res.error || 'Failed to write backup file');
            }
        } catch (err) {
            console.error(err);
            await alert.error('Export Error', 'An unexpected error occurred during export.');
        } finally {
            isProcessing = false;
        }
    }

    async function handleRestoreBackup() {
        const confirmed = await alert.confirm(
            'Restore Database',
            'This will import records from the selected JSON backup file. Continue?'
        );
        if (!confirmed) return;

        try {
            isProcessing = true;
            const res = await window.backupAPI.restoreBackup();
            if (!res) {
                return alert.error('Restore Error', 'No response received');
            }
            if (res.status === 'error') {
                await alert.error('Restore Error', res.error || 'Failed to restore database.');
                return;
            }

            if (res.data) {
                await invalidateAll();
                await alert.success('Success', 'Database restored and merged successfully.');
            }
        } catch (err) {
            console.error(err);
            await alert.error('Restore Error', 'An unexpected error occurred during restoration.');
        } finally {
            isProcessing = false;
        }
    }

    async function handleSaveGitHubSettings() {
        try {
            isProcessing = true;
            const config = await window.publicScheduleAPI.saveConfig({
                owner: githubOwner,
                repo: githubRepo,
                branch: githubBranch
            });
            if (config.status !== 'success') {
                await alert.error('GitHub Settings Error', config.error || 'Could not save GitHub settings.');
                return;
            }

            if (rememberGitHubToken && githubToken.trim()) {
                const tokenResult = await window.publicScheduleAPI.saveToken(githubToken);
                if (tokenResult.status !== 'success') {
                    await alert.error('Token Not Saved', tokenResult.error || 'Could not securely save the token. You can still enter it each time you publish.');
                    githubTokenSaved = false;
                } else {
                    githubTokenSaved = true;
                    githubToken = '';
                }
            }
            await alert.success('Settings Saved', 'GitHub publishing settings were saved.');
        } catch (error) {
            await alert.error('GitHub Settings Error', error instanceof Error ? error.message : 'Could not save GitHub settings.');
        } finally {
            isProcessing = false;
        }
    }

    async function handleForgetGitHubToken() {
        const result = await window.publicScheduleAPI.clearToken();
        if (result.status === 'success') {
            githubTokenSaved = false;
            await alert.success('Token Removed', 'The saved GitHub token was removed from this device.');
        } else {
            await alert.error('Token Error', result.error || 'Could not remove the saved token.');
        }
    }

    async function handleSaveSchedulePassword() {
        try {
            const result = await window.publicScheduleAPI.savePassword(sharedSchedulePassword);
            if (result.status !== 'success') {
                await alert.error('Password Not Saved', result.error || 'Could not securely save the shared password.');
                return;
            }
            sharedSchedulePasswordSaved = true;
            sharedSchedulePassword = '';
            await alert.success('Password Saved', 'The shared password is encrypted on this device.');
        } catch (error) {
            await alert.error('Password Not Saved', error instanceof Error ? error.message : 'Could not securely save the shared password.');
        }
    }

    async function handleForgetSchedulePassword() {
        const result = await window.publicScheduleAPI.clearPassword();
        if (result.status === 'success') {
            sharedSchedulePasswordSaved = false;
            await alert.success('Password Removed', 'The saved schedule password was removed from this device.');
        } else {
            await alert.error('Password Error', result.error || 'Could not remove the saved password.');
        }
    }

    async function handlePublishSchedule() {
        const passwordToPublish = sharedSchedulePassword;
        if (passwordToPublish && passwordToPublish.length < 12) {
            await alert.error('Password Too Short', 'The shared schedule password must be at least 12 characters.');
            return;
        }
        if (!passwordToPublish && !sharedSchedulePasswordSaved) {
            await alert.error('Password Required', 'Enter and save the shared schedule password before publishing.');
            return;
        }

        const confirmed = await alert.confirm(
            'Publish public schedule?',
            'The schedule data will be encrypted before it is uploaded to a public GitHub repository. Anyone with the shared password can decrypt and view it. Renter names, contact details, and prices are not included.'
        );
        if (!confirmed) return;

        try {
            isProcessing = true;
            publishResult = '';
            const config = await window.publicScheduleAPI.saveConfig({
                owner: githubOwner,
                repo: githubRepo,
                branch: githubBranch
            });
            if (config.status !== 'success') {
                await alert.error('Publish Error', config.error || 'Could not save GitHub settings.');
                return;
            }
            if (passwordToPublish && secureStorageAvailable) {
                const passwordResult = await window.publicScheduleAPI.savePassword(passwordToPublish);
                if (passwordResult.status !== 'success') {
                    await alert.error('Password Not Saved', passwordResult.error || 'Could not securely save the shared password.');
                    return;
                }
                sharedSchedulePasswordSaved = true;
            }
            if (rememberGitHubToken && githubToken.trim()) {
                const tokenResult = await window.publicScheduleAPI.saveToken(githubToken);
                if (tokenResult.status !== 'success') {
                    await alert.error('Token Not Saved', tokenResult.error || 'Could not securely save the token. The token will still be used for this publish only.');
                } else {
                    githubTokenSaved = true;
                    githubToken = '';
                }
            }
            const result = await window.publicScheduleAPI.publish(githubToken, passwordToPublish);
            if (result.status !== 'success' || !result.data) {
                await alert.error('Publish Error', result.error || 'Could not publish schedule.');
                return;
            }
            if (secureStorageAvailable) sharedSchedulePassword = '';
            publishResult = `Published ${result.data.eventCount} events. Enable GitHub Pages for this repository using branch "${githubBranch}" and folder "/docs".`;
            await alert.success('Schedule Published', publishResult);
        } catch (error) {
            await alert.error('Publish Error', error instanceof Error ? error.message : 'Could not publish the schedule.');
        } finally {
            isProcessing = false;
        }
    }
</script>

<div class="h-full w-full bg-surface flex justify-center py-6">
    <div class="py-6 max-w-4xl w-full gap-6 flex flex-col px-4 overflow-y-auto">

        <!-- Database Backup & Recovery (Primary Focus) -->
        <div>
            <h2 class="text-lg font-bold text-slate-900 pb-3 border-b mb-4">Database Backup & Recovery</h2>
            <div class="bg-tertiary shadow-xl rounded-lg p-6 border-t-6 rounded-t-none border-secondary">
                <div class="mb-5">
                    <label for="backup-dir" class="text-xs font-bold uppercase text-slate-500 block mb-1">
                        Backup Storage Directory
                    </label>
                    <div class="flex gap-2">
                        <input
                                id="backup-dir"
                                type="text"
                                readonly
                                value={backupDir || 'No folder selected'}
                                class="flex-1 px-3 py-2 text-sm bg-slate-50 border rounded-md text-slate-600 focus:outline-none"
                        />
                        <Button variant="subtle" onclick={handleSelectDirectory}>Browse</Button>
                    </div>
                </div>

                <div class="flex flex-wrap gap-3">
                    <Button onclick={handleCreateBackup} disabled={!backupDir || isProcessing}>
                        {isProcessing ? 'Working...' : 'Export Backup JSON'}
                    </Button>
                    <Button variant="subtle" onclick={handleRestoreBackup} disabled={isProcessing}>
                        Import & Merge JSON
                    </Button>
                </div>
            </div>
        </div>

        <!-- Public Schedule Website (Collapsible Accordion + Horizontal Grid) -->
        <div class="bg-tertiary shadow-xl rounded-lg border-t-6 rounded-t-none border-secondary">
            <button
                    type="button"
                    onclick={() => (isPublishOpen = !isPublishOpen)}
                    aria-expanded={isPublishOpen}
                    class="w-full p-6 flex items-center justify-between bg-tertiary hover:bg-slate-50/80 transition-colors cursor-pointer text-left"
            >
                <div class="flex items-center gap-3">
                    <div>
                        <div class="flex items-center gap-2.5">
                            <h2 class="text-base font-bold text-slate-900">Public Schedule Website</h2>
                            {#if githubOwner && githubRepo && sharedSchedulePasswordSaved}
                                <span class="px-2 py-0.5 text-xs font-semibold rounded-full bg-green-100 text-green-800">
                                    Configured
                                </span>
                            {/if}
                        </div>
                        <p class="text-xs text-text-muted mt-0.5">
                            Publish an encrypted, read-only calendar to a public GitHub Pages repository.
                        </p>
                    </div>
                </div>
                <span class="text-xs font-bold text-slate-500 transition-transform duration-200 {isPublishOpen ? 'rotate-180' : ''}">
                    ▼
                </span>
            </button>

            {#if isPublishOpen}
                <div class="px-6 pb-6 pt-4 border-t border-slate-200/80 flex flex-col gap-5">
                    <!-- Repository Coordinates (3 Columns) -->
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <label class="text-xs font-bold uppercase text-slate-500">
                            GitHub owner
                            <input
                                    bind:value={githubOwner}
                                    autocomplete="off"
                                    class="mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm !text-slate-900 placeholder:text-slate-400 normal-case"
                                    placeholder="account or organization"
                            />
                        </label>
                        <label class="text-xs font-bold uppercase text-slate-500">
                            Repository
                            <input
                                    bind:value={githubRepo}
                                    autocomplete="off"
                                    class="mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm !text-slate-900 placeholder:text-slate-400 normal-case"
                                    placeholder="public-calendar"
                            />
                        </label>
                        <label class="text-xs font-bold uppercase text-slate-500">
                            Branch
                            <input
                                    bind:value={githubBranch}
                                    autocomplete="off"
                                    class="mt-1 w-full rounded-md border bg-white px-3 py-2 text-sm !text-slate-900 placeholder:text-slate-400 normal-case"
                                    placeholder="main"
                            />
                        </label>
                    </div>

                    <!-- Security & Credentials (2 Columns Side-by-Side) -->
                    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <!-- Shared Schedule Password -->
                        <div class="flex flex-col gap-2 bg-slate-50/70 p-3.5 rounded-md border border-slate-200/70">
                            <label for="schedule-password" class="text-xs font-bold uppercase text-slate-500">
                                Shared password (min 12 chars)
                            </label>
                            <input
                                    id="schedule-password"
                                    bind:value={sharedSchedulePassword}
                                    type="password"
                                    minlength="12"
                                    maxlength="1024"
                                    autocomplete="new-password"
                                    class="w-full rounded-md border bg-white px-3 py-1.5 text-sm !text-slate-900 placeholder:text-slate-400"
                                    placeholder={sharedSchedulePasswordSaved ? 'Saved securely; blank to keep' : 'Set visitor password'}
                            />
                            <div class="flex flex-wrap items-center justify-between gap-2 mt-1">
                                <Button
                                        variant="subtle"
                                        onclick={handleSaveSchedulePassword}
                                        disabled={!secureStorageAvailable || sharedSchedulePassword.length < 12}
                                >
                                    Save password
                                </Button>
                                {#if sharedSchedulePasswordSaved}
                                    <div class="flex items-center gap-2">
                                        <span class="text-xs text-green-700 font-medium">Saved</span>
                                        <button type="button" class="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer" onclick={handleForgetSchedulePassword}>
                                            Forget
                                        </button>
                                    </div>
                                {/if}
                            </div>
                            {#if !secureStorageAvailable}
                                <p class="text-xs text-amber-700">Secure storage unavailable; enter each time.</p>
                            {/if}
                        </div>

                        <!-- GitHub Access Token -->
                        <div class="flex flex-col gap-2 bg-slate-50/70 p-3.5 rounded-md border border-slate-200/70">
                            <label for="github-token" class="text-xs font-bold uppercase text-slate-500">
                                GitHub fine-grained token
                            </label>
                            <input
                                    id="github-token"
                                    bind:value={githubToken}
                                    type="password"
                                    autocomplete="new-password"
                                    class="w-full rounded-md border bg-white px-3 py-1.5 text-sm !text-slate-900 placeholder:text-slate-400"
                                    placeholder={githubTokenSaved ? 'Saved securely; blank to keep' : 'Paste token to publish'}
                            />
                            <div class="flex flex-wrap items-center justify-between gap-2 mt-1">
                                <label class="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                                    <input type="checkbox" bind:checked={rememberGitHubToken} disabled={!secureStorageAvailable} />
                                    Remember encrypted
                                </label>
                                {#if githubTokenSaved}
                                    <div class="flex items-center gap-2">
                                        <span class="text-xs text-green-700 font-medium">Saved</span>
                                        <button type="button" class="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer" onclick={handleForgetGitHubToken}>
                                            Forget
                                        </button>
                                    </div>
                                {/if}
                            </div>
                            {#if !secureStorageAvailable}
                                <p class="text-xs text-amber-700">Secure storage unavailable; enter each time.</p>
                            {/if}
                        </div>
                    </div>

                    <!-- Footer: Compact Help Text + Action Buttons -->
                    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-100">
                        <p class="text-xs text-text-muted max-w-md">
                            Requires <strong>Contents: Read and write</strong> permission. Publishes encrypted AES-GCM data to <code>docs/</code> for GitHub Pages (branch <strong>{githubBranch || 'main'}</strong>).
                        </p>
                        <div class="flex flex-wrap items-center gap-2 shrink-0">
                            <Button variant="subtle" onclick={handleSaveGitHubSettings} disabled={isProcessing || !hasLoadedGitHubConfig}>
                                Save settings
                            </Button>
                            <Button
                                    onclick={handlePublishSchedule}
                                    disabled={isProcessing || !hasLoadedGitHubConfig || !githubOwner.trim() || !githubRepo.trim()}
                            >
                                {isProcessing ? 'Publishing…' : 'Publish schedule'}
                            </Button>
                        </div>
                    </div>

                    {#if publishResult}
                        <p class="text-xs font-medium text-green-700 bg-green-50 p-2.5 rounded border border-green-200">{publishResult}</p>
                    {/if}
                </div>
            {/if}
        </div>

        <span class="text-xs text-text-muted font-mono">v{version}</span>
    </div>
</div>