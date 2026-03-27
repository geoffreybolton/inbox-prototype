"use client";

import { useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";

const SignIn = () => {
    const { data: session } = useSession();
    const [showEmailField, setShowEmailField] = useState(false);
    const [showPasswordField, setShowPasswordField] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");

    const onEmailClick = () => {
        setShowEmailField(true);
    };

    const onContinueWithEmail = () => {
        setShowPasswordField(true);
    };

    const onSignIn = async () => {
        await signIn("credentials", { email, password });
    };

    return (
        <div>
            {session?.user ? (
                <button onClick={() => signOut()} style={{ cursor: "pointer" }}>Sign Out</button>
            ) : (
                <>
                    <button onClick={() => signIn("google")} style={{ cursor: "pointer" }}>
                        Sign In with Google
                    </button>
                    <button onClick={() => signIn("facebook")} style={{ cursor: "pointer" }}>
                        Sign In with Facebook
                    </button>
                    {!showEmailField && (
                        <p onClick={onEmailClick} style={{ cursor: "pointer" }}>
                            Continue with Email
                        </p>
                    )}
                    {showEmailField && !showPasswordField && (
                        <div>
                            <input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="Enter your email"
                            />
                            <button onClick={onContinueWithEmail} style={{ cursor: "pointer" }}>
                                Continue with Email
                            </button>
                        </div>
                    )}
                    {showEmailField && showPasswordField && (
                        <>
                            <div>
                                <input
                                    type="email"
                                    value={email}
                                    placeholder="Enter your email"
                                    disabled
                                />
                            </div>
                            <div>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Enter your password"
                                />
                                <button onClick={onSignIn} style={{ cursor: "pointer" }}>
                                    Sign In with Email
                                </button>
                            </div>
                        </>
                    )}
                </>
            )}
        </div>
    );
};

export default SignIn;
