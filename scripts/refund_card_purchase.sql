CREATE OR REPLACE FUNCTION public.refund_card_purchase(
    user_uuid UUID,
    refund_amount DECIMAL
)
RETURNS JSON AS $$
DECLARE
    user_exists BOOLEAN;
BEGIN
    -- 1. Verify the user wallet exists before issuing a refund
    SELECT EXISTS(SELECT 1 FROM public.user_wallets WHERE user_id = user_uuid) INTO user_exists;
    IF NOT user_exists THEN
        RETURN json_build_object('success', false, 'error', 'Wallet not found for this user');
    END IF;

    -- 2. Lock the row and add the funds back to the user's live ledger balance
    UPDATE public.user_wallets
    SET usd_balance = usd_balance + refund_amount,
        updated_at = timezone('utc'::text, now())
    WHERE user_id = user_uuid;

    -- 3. Return a clean success status
    RETURN json_build_object('success', true, 'refunded_amount', refund_amount);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
