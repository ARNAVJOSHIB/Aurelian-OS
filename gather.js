const fs = require('fs');
const path = require('path');

const rootDir = 'f:\\\\Aurelian OS';
const excludeDirs = ['.git', 'node_modules', 'dist', '.architecture', 'undici-types', 'v8-compile-cache-lib', 'yn'];
const includeExts = ['.ts', '.json', '.md'];

function getAllFiles(dir, fileList = []) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
        const filePath = path.join(dir, file);
        if (fs.statSync(filePath).isDirectory()) {
            if (!excludeDirs.includes(file)) {
                getAllFiles(filePath, fileList);
            }
        } else {
            if (includeExts.includes(path.extname(file)) && !file.includes('package-lock.json')) {
                fileList.push(filePath);
            }
        }
    }
    return fileList;
}

const allFiles = getAllFiles(rootDir);
let prompt = `You are the Principal Engineer and Architecture Guardian for AURELIAN OS.
Your task is to build the Aurelian OS from scratch up to the Alpha 0.0.1 level.
Below is the exact project state, including all architecture specifications, templates, and the TypeScript implementation of the Kernel and Playground.

Please recreate this exact directory structure and populate these files.

`;

for (const filePath of allFiles) {
    const relativePath = path.relative(rootDir, filePath).replace(/\\\\/g, '/');
    const ext = path.extname(filePath).substring(1) || 'text';
    const content = fs.readFileSync(filePath, 'utf8');
    prompt += '### File: ' + relativePath + '\\n\\n' +
              '```' + ext + '\\n' + content + '\\n```\\n\\n';
}

prompt += "Once you have created all these files, please verify that the Kernel passes all unit tests by running the test suite, and ensure that the architecture is intact according to the AGENTS.md charter.";

const outFile = path.join(rootDir, 'Aurelian_OS_Generation_Prompt.md');
fs.writeFileSync(outFile, prompt);
console.log('Wrote prompt to: ' + outFile);
