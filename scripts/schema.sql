-- 1. Card Tiers Catalog Table (Pricing & Membership Rules)
CREATE TABLE public.card_tiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    selling_price DECIMAL(12,2) NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 2. User Wallets Table (Internal Financial Ledger)
CREATE TABLE public.user_wallets (
    user_id UUID PRIMARY KEY, -- Maps directly to Supabase Auth User UUID
    usd_balance DECIMAL(12,2) DEFAULT 0.00 NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Track Issued Virtual/Physical Cards
CREATE TABLE public.user_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.user_wallets(user_id),
    kripicard_id TEXT UNIQUE NOT NULL, -- The tracking ID returned by Kripicard API
    status TEXT DEFAULT 'pending' NOT NULL, -- pending, active, suspended
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 4. Track Live Real-Time Expenditures from Webhooks
CREATE TABLE public.card_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    card_id UUID REFERENCES public.user_cards(id), -- FIXED: Changed to reference the UUID Primary Key
    kripicard_raw_id TEXT NOT NULL,                -- Keeps a record of the raw string ID from the webhook
    amount DECIMAL(12,2) NOT NULL,
    merchant TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);
