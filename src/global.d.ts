


export { };

// Extending the Window interface
declare global {
    interface Window {
        renderReviewWidget: (elementId: string, config: WidgetConfig) => void;
        Commerce?: any;
    }
}

interface Window {
    Commerce?: any;
}

import NextAuth from "next-auth";




// In your types or directly in the file
declare module "next-auth" {
    interface Session {
        user?: {
            id: string;
            name?: string | null;
            email?: string | null;
            image?: string | null;
            accessToken?: string;
            role?: string;
            global?: boolean;
        };
        provider?: string | null;
        accessToken?: string;
        refreshToken?: string;
    }
}

declare module "next-auth/jwt" {
    interface JWT {
        name?: string | null;
        email?: string | null;
        sub?: string;
        role?: string;
        global?: boolean;
        roleFetchedAt?: number;
        provider?: string;
        accessToken?: string;
        accessTokenExpires?: number;
        refreshToken?: string;
        sessionStartedAt?: number;
        maxAge?: number;
        error?: string;
        user?: {
            id: string;
            name?: string | null;
            email?: string | null;
            image?: string | null;
        };
    }
}

export interface WidgetConfig {
    widgetId: string;
    title?: string;
    color?: string;
    backgroundColor?: string;
    showRatings?: boolean;
    displayMode?: string;
    showAvatar?: boolean;
    customizeBackground?: any
}

