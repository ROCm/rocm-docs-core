// Strip non-version prefixes (such as "docs-") from version labels displayed in
// the Read the Docs flyout menu while leaving URLs, attributes, and non-version
// labels (e.g. "latest", "develop") untouched.
//
// Read the Docs Addons renders the flyout asynchronously inside a
// <readthedocs-flyout> Web Component (using an open Shadow DOM in modern
// versions, or light DOM otherwise) and fires "readthedocs-addons-data-ready"
// when project metadata is available. Legacy Read the Docs builds instead
// inject a div.rst-versions / div.rst-other-versions tree. This script handles
// both without depending on jQuery.

(function () {
    "use strict";

    const ELEMENT_NODE = 1;
    const TEXT_NODE = 3;

    // Match optional leading whitespace / legacy "v: " label, one or more
    // non-numeric prefix segments separated by "-", "_", or "/" (e.g. "docs-"),
    // followed by a numeric version (e.g. "6.2.4", "10.2.0", "7.13.0-preview",
    // "25.05", "v7.0") and optional trailing whitespace.
    // The character classes in the prefix group are disjoint, keeping matching
    // linear-time and making the transformation strictly idempotent.
    const VERSION_PREFIX_REGEX =
        /^(\s*(?:v:\s*)?)(?:[^\s0-9\-_/]+[-_/]+)+(v?\d+(?:\.\d+)+(?:[-+][^\s]*)?)(\s*)$/i;

    const observedRoots = new WeakSet();
    const observedHosts = new WeakSet();

    function formatVersionText(text) {
        return text.replace(VERSION_PREFIX_REGEX, "$1$2$3");
    }

    // Update only Text nodes so child elements (such as SVG icons in the
    // flyout header) and Lit comment markers remain intact.
    function renameTextNodes(element) {
        for (const child of element.childNodes) {
            if (child.nodeType === TEXT_NODE) {
                const original = child.nodeValue;
                if (!original) {
                    continue;
                }
                const updated = formatVersionText(original);
                if (updated !== original) {
                    child.nodeValue = updated;
                }
            } else if (
                child.nodeType === ELEMENT_NODE &&
                child.tagName.toLowerCase() !== "svg"
            ) {
                renameTextNodes(child);
            }
        }
    }

    function findVersionsList(root, fallbackToFirst) {
        const byClass = root.querySelector("dl.versions");
        if (byClass) {
            return byClass;
        }
        const lists = root.querySelectorAll("dl");
        for (const dl of lists) {
            const dt = dl.querySelector("dt");
            if (dt && dt.textContent.trim().toLowerCase() === "versions") {
                return dl;
            }
        }
        if (fallbackToFirst) {
            return root.querySelector("dl:first-child");
        }
        return null;
    }

    function renameAddonsFlyout(flyout) {
        const root = flyout.shadowRoot || flyout;
        const headerVersion =
            root.querySelector("header .version") ||
            root.querySelector("header");
        if (headerVersion) {
            renameTextNodes(headerVersion);
        }

        const versionsList = findVersionsList(root, false);
        if (versionsList) {
            versionsList.querySelectorAll("a").forEach(renameTextNodes);
        }
    }

    function renameLegacyFlyout(container) {
        const currentVersion = container.querySelector(".rst-current-version");
        if (currentVersion) {
            renameTextNodes(currentVersion);
        }

        const otherVersions = container.matches("div.rst-other-versions")
            ? container
            : container.querySelector("div.rst-other-versions");
        if (!otherVersions) {
            return;
        }

        const versionsList = findVersionsList(otherVersions, true);
        if (versionsList) {
            versionsList.querySelectorAll("a").forEach(renameTextNodes);
        }
    }

    function observeRoot(root, callback) {
        if (
            !root ||
            typeof MutationObserver !== "function" ||
            observedRoots.has(root)
        ) {
            return;
        }
        observedRoots.add(root);
        const observer = new MutationObserver(callback);
        observer.observe(root, {
            childList: true,
            subtree: true,
            characterData: true,
        });
    }

    function attachAddonsFlyout(flyout) {
        const root = flyout.shadowRoot || flyout;
        observeRoot(root, () => renameAddonsFlyout(flyout));
        renameAddonsFlyout(flyout);

        if (
            flyout.updateComplete &&
            typeof flyout.updateComplete.then === "function"
        ) {
            flyout.updateComplete.then(
                () => {
                    if (
                        flyout.shadowRoot &&
                        !observedRoots.has(flyout.shadowRoot)
                    ) {
                        observeRoot(flyout.shadowRoot, () =>
                            renameAddonsFlyout(flyout)
                        );
                    }
                    renameAddonsFlyout(flyout);
                },
                () => {}
            );
        }
    }

    function attachLegacyFlyout(container) {
        observeRoot(container, () => renameLegacyFlyout(container));
        renameLegacyFlyout(container);
    }

    function scanNode(node) {
        if (!node || node.nodeType !== ELEMENT_NODE) {
            return;
        }

        if (node.matches("readthedocs-flyout")) {
            attachAddonsFlyout(node);
        } else {
            node.querySelectorAll("readthedocs-flyout").forEach(
                attachAddonsFlyout
            );
        }

        if (node.matches("div.rst-versions")) {
            attachLegacyFlyout(node);
        } else {
            node.querySelectorAll("div.rst-versions").forEach(
                attachLegacyFlyout
            );
        }

        if (
            node.matches("div.rst-other-versions") &&
            !node.closest("div.rst-versions")
        ) {
            attachLegacyFlyout(node);
        } else {
            node.querySelectorAll("div.rst-other-versions").forEach((el) => {
                if (!el.closest("div.rst-versions")) {
                    attachLegacyFlyout(el);
                }
            });
        }
    }

    function scanDocument() {
        document
            .querySelectorAll("readthedocs-flyout")
            .forEach(attachAddonsFlyout);
        document
            .querySelectorAll("div.rst-versions")
            .forEach(attachLegacyFlyout);
        document.querySelectorAll("div.rst-other-versions").forEach((el) => {
            if (!el.closest("div.rst-versions")) {
                attachLegacyFlyout(el);
            }
        });
    }

    function init() {
        scanDocument();

        const target = document.body || document.documentElement;
        if (
            target &&
            typeof MutationObserver === "function" &&
            !observedHosts.has(target)
        ) {
            observedHosts.add(target);
            const bodyObserver = new MutationObserver((mutations) => {
                for (const mutation of mutations) {
                    for (const added of mutation.addedNodes) {
                        scanNode(added);
                    }
                }
            });
            bodyObserver.observe(target, {
                childList: true,
                subtree: true,
            });
        }
    }

    document.addEventListener("readthedocs-addons-data-ready", scanDocument);

    if (
        typeof customElements !== "undefined" &&
        typeof customElements.whenDefined === "function"
    ) {
        customElements
            .whenDefined("readthedocs-flyout")
            .then(scanDocument, () => {});
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init, { once: true });
    } else {
        init();
    }
})();
