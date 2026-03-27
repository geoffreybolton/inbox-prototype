export async function extendSession(sessionToken: string, userId: string) {
    try {
        console.log("Extending session for token =", sessionToken);
        const resp = await fetch("/api/extendSession", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionToken, userId }),
        });
        if (!resp.ok) {
            console.error("Failed to extend session:", await resp.text());
        } else {
            await resp.json();
        }
    } catch (err) {
        console.error("extendSession error:", err);
    }
}
