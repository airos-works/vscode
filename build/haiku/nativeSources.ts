/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

// Copies the sources of the app's native modules, and the packages building
// them needs, for native.sh and cross.sh:
//   node build/haiku/nativeSources.ts <node_modules directory> <module>...
// pnpm keeps each package's dependencies next to it in its store, so this
// lays them out as npm would: a package in the top folder, unless another
// version of it is there already; then in the node_modules of the package
// that needs it. Prebuilt binaries and earlier builds stay behind.

import * as fs from 'fs';
import * as path from 'path';

const root = path.dirname(path.dirname(import.meta.dirname));
const [destination, ...modules] = process.argv.slice(2);
if (!destination || modules.length === 0) {
	throw new Error('usage: nativeSources.ts <node_modules directory> <module>...');
}

/**
 * The folder of the package `name` that Node.js resolves from `from`.
 */
function resolvePackage(name: string, from: string): string {
	for (let directory = from; ; directory = path.dirname(directory)) {
		const candidate = path.join(directory, 'node_modules', name);
		if (fs.existsSync(path.join(candidate, 'package.json'))) {
			return fs.realpathSync(candidate);
		}
		if (path.dirname(directory) === directory) {
			throw new Error(`${name} is not installed (needed from ${from})`);
		}
	}
}

/** Which source folder each destination folder holds. */
const placed = new Map<string, string>();

function copyPackage(name: string, source: string, parent: string): void {
	const top = path.join(destination, name);
	const target = !placed.has(top) || placed.get(top) === source ? top : path.join(parent, 'node_modules', name);
	if (placed.get(target) === source) {
		return;
	}
	if (placed.has(target)) {
		throw new Error(`two versions of ${name} are needed in ${parent}`);
	}
	placed.set(target, source);
	fs.cpSync(source, target, {
		recursive: true,
		dereference: true,
		filter: file => !/^(prebuilds|build|node_modules)$/.test(path.basename(file)) || path.dirname(file) !== source,
	});
	const packageJson = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
	for (const dependency of Object.keys(packageJson.dependencies ?? {})) {
		copyPackage(dependency, resolvePackage(dependency, source), target);
	}
}

for (const module of modules) {
	copyPackage(module, resolvePackage(module, root), destination);
}
for (const target of placed.keys()) {
	console.log(path.relative(destination, target));
}
