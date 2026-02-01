export interface PriceRecord {
    price: number;
    timestamp: number; // Unix millis
}

export interface AppSettings {
    cacheHours: number;
}

const STORAGE_KEYS = {
    PRICE: 'goldery_price_data',
    SETTINGS: 'goldery_app_settings',
    API_LOGS: 'goldery_api_request_logs'
};

/**
 * Service to handle Gold Price persistence and Rate Limiting client-side.
 */
export const GoldPriceService = {

    // --- Price Persistence ---
    savePrice: (price: number, metal: string = 'XAU'): void => {
        const record: PriceRecord = {
            price,
            timestamp: Date.now(),
        };
        localStorage.setItem(`${STORAGE_KEYS.PRICE}_${metal}`, JSON.stringify(record));
    },

    getPriceRecord: (metal: string = 'XAU'): PriceRecord | null => {
        const data = localStorage.getItem(`${STORAGE_KEYS.PRICE}_${metal}`);
        return data ? JSON.parse(data) : null;
    },

    // --- Settings Persistence ---
    saveSettings: (settings: AppSettings) => {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    },

    getSettings: (): AppSettings => {
        const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        return data ? JSON.parse(data) : { cacheHours: 10 };
    },

    // --- API Rate Limiting (10 req / 60 min) ---

    /**
     * Checks if we are allowed to make a new API call.
     * Cleans up old logs automatically.
     */
    getUsageStatus: (): { allowed: boolean; remaining: number; nextResetMs: number } => {
        const rawLogs = localStorage.getItem(STORAGE_KEYS.API_LOGS);
        let logs: number[] = rawLogs ? JSON.parse(rawLogs) : [];
        const now = Date.now();
        const oneHourAgo = now - (60 * 60 * 1000);

        // Filter out requests older than 1 hour
        const activeLogs = logs.filter(ts => ts > oneHourAgo);

        // Update storage if we cleaned anything
        if (activeLogs.length !== logs.length) {
            localStorage.setItem(STORAGE_KEYS.API_LOGS, JSON.stringify(activeLogs));
        }

        const used = activeLogs.length;
        const limit = 10;
        const remaining = Math.max(0, limit - used);
        const allowed = remaining > 0;

        // Calculate when the oldest active request expires (freeing up a slot)
        let nextResetMs = 0;
        if (used >= limit) {
            // Sort just in case, though they should be chronological
            activeLogs.sort((a, b) => a - b);
            const oldest = activeLogs[0];
            // It expires 1 hour after it was made
            const expiry = oldest + (60 * 60 * 1000);
            nextResetMs = Math.max(0, expiry - now);
        }

        return { allowed, remaining, nextResetMs };
    },

    /**
     * Log a successful API request to the history
     */
    logRequest: () => {
        const rawLogs = localStorage.getItem(STORAGE_KEYS.API_LOGS);
        let logs: number[] = rawLogs ? JSON.parse(rawLogs) : [];
        logs.push(Date.now());
        localStorage.setItem(STORAGE_KEYS.API_LOGS, JSON.stringify(logs));
    }
};
