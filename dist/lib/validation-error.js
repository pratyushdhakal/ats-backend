function getIssueKey(path) {
    const [first, ...rest] = path ?? [];
    if (typeof first === "undefined")
        return undefined;
    const root = typeof first === "object" && first !== null ? String(first.key) : String(first);
    if (rest.length === 0)
        return root;
    const suffix = rest
        .map((segment) => {
        if (typeof segment === "object" && segment !== null)
            return `.${String(segment.key)}`;
        if (typeof segment === "number")
            return `[${segment}]`;
        return `.${String(segment)}`;
    })
        .join("");
    return `${root}${suffix}`;
}
export function toRHFErrors(issues) {
    const errors = {};
    for (const issue of issues) {
        const key = getIssueKey(issue.path) ?? "root";
        // Keep first error per field — matches RHF's single message per field
        if (errors[key])
            continue;
        errors[key] = {
            message: issue.message,
            type: issue.code != null ? String(issue.code) : "validation",
        };
    }
    return errors;
}
export function validationHook(result, c) {
    if (!result.success) {
        return c.json({
            message: "Validation failed",
            errors: toRHFErrors(result.error ?? []),
        }, 400);
    }
    return undefined;
}
