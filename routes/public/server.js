const express = require('express');
const { createClient } = require('@supabase/supabase-js');
const app = express();

app.use(express.json());

// 1. DYNAMIC SECURE DATABASE AUTHORIZATION CLIENT
// Automatically binds your private keys from your hosting variables manager safely
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY;
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// 2. HEADLESS OPERATOR ENTRY ENDPOINT
app.post('/api/voice-command', async (req, res) => {
    try {
        const { actionType, recipientName, mediaType, payloadContent } = req.body;
        
        console.log(`[Vocal Trigger]: Mode -> ${actionType} | Target Name -> ${recipientName}`);
        
        const targetUser = recipientName ? recipientName.toLowerCase().trim() : "unknown";

        // 3. LIVE SUPABASE SQL USER PROFILE LOOKUP
        const { data: foundTarget, error } = await supabase
            .from('profiles') 
            .select('username, status, rls_tier')
            .eq('username', targetUser)
            .single();

        // Fallback catch block if name is missing from the database
        if (error || !foundTarget) {
            return res.json({
                success: false,
                executeNativeTrigger: false,
                narration: `Operation failed. No individual named ${recipientName} is registered in the database.`
            });
        }

        // 4. CASE A: CONVERSATIONAL MESSENGER CHAT PIPELINE
        if (actionType === "DISPATCH_CHAT") {
            const { error: insertError } = await supabase
                .from('messages')
                .insert([
                    { recipient_username: targetUser, message_body: payloadContent, created_at: new Date() }
                ]);

            if (insertError) throw insertError;

            return res.json({
                success: true,
                executeNativeTrigger: false,
                narration: `Message successfully delivered to ${foundTarget.username}.`
            });
        }

        // 5. CASE B: NATIVE AUDIO/VIDEO HARDWARE HOOK
        if (actionType === "INITIALIZE_CALL") {
            if (foundTarget.status !== "online") {
                return res.json({
                    success: false,
                    executeNativeTrigger: false,
                    narration: `Call dropped. ${recipientName} is offline at this moment.`
                });
            }

            // Passes signaling requirements directly back to your invisible index.html script hooks
            return res.json({
                success: true,
                executeNativeTrigger: true,
                config: {
                    target: foundTarget.username,
                    mode: mediaType,
                    payload: payloadContent
                },
                narration: `Initializing ${mediaType} connection handle to ${recipientName} as recommended.`
            });
        }

        return res.json({
            success: false,
            executeNativeTrigger: false,
            narration: "System active. Awaiting voice instructions."
        });

    } catch (err) {
        console.error("System controller critical drop:", err);
        res.status(500).json({ success: false, narration: "Core communication channel failure." });
    }
});

// Port binding configuration
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`MBgramme Operator Processing engine running on port ${PORT}`));
