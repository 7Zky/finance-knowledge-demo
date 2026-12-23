// The pinned CPU runtime imports the old default export. simple-git 4 uses named exports.
export * from "simple-git-modern";
export { simpleGit as default } from "simple-git-modern";
