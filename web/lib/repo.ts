export const REPO_URL =
  "https://github.com/khkim6040/job-description-driven-development";

/**
 * Links a repository-relative path to the file or directory on GitHub.
 * A trailing segment with a dot is treated as a file (blob); anything else as a directory (tree).
 */
export function repoUrl(path: string): string {
  const last = path.split("/").filter(Boolean).pop() ?? "";
  const kind = last.includes(".") ? "blob" : "tree";
  return `${REPO_URL}/${kind}/main/${path.replace(/^\/+/, "")}`;
}
