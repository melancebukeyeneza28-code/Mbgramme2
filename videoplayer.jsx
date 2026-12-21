import React, { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';

export default function VideoPlayer({ streamId, streamUrl }) {
  const [isPremium, setIsPremium] = useState(false);
  const [timeLeft, setTimeLeft] = useState(15 * 60); // 15 minutes in seconds
  const [showPaywall, setShowPaywall] = useState(false);

  useEffect(() => {
    checkUserStatus();
    
    // Start the countdown timer
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1 && !isPremium) {
          setShowPaywall(true);
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isPremium]);

  async function checkUserStatus() {
    const { data } = await supabase.from('profiles').select('is_premium').single();
    if (data?.is_premium) setIsPremium(true);
  }

  async function handleUnlock() {
    const { error } = await supabase.rpc('buy_video_access', { 
      stream_id: streamId, 
      cost: 500 
    });

    if (error) {
      alert(error.message);
    } else {
      setIsPremium(true);
      setShowPaywall(false);
    }
  }

  return (
    <div style={containerStyle}>
      {showPaywall ? (
        <div style={paywallStyle}>
          <h2>⏳ Free Preview Ended</h2>
          <p>Pay 500 FBU to continue watching this live event.</p>
          <button onClick={handleUnlock} style={buttonStyle}>Unlock with Wallet</button>
        </div>
      ) : (
        <div style={playerWrapper}>
          <video src={streamUrl} controls style={{width: '100%'}} />
          {!isPremium && (
            <div style={timerBadge}>
              Free Preview: {Math.floor(timeLeft / 60)}:{(timeLeft % 60).toString().padStart(2, '0')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Mobile-friendly styles
const containerStyle = { background: '#000', color: '#fff', borderRadius: '10px', overflow: 'hidden' };
const paywallStyle = { padding: '40px', textAlign: 'center', background: '#222' };
const buttonStyle = { padding: '12px 24px', backgroundColor: '#FFD700', color: '#000', border: 'none', borderRadius: '5px', fontWeight: 'bold' };
const playerWrapper = { position: 'relative' };
const timerBadge = { position: 'absolute', top: '10px', right: '10px', background: 'rgba(0,0,0,0.7)', padding: '5px 10px', borderRadius: '5px' };
cat << 'EOF' > videoplayer.jsx
import React, { useState, useEffect } from 'react';
import { supabase } from './lib/supabase'; 

export default function VideoPlayer({ streamId, streamUrl }) {
  const [isPremium, setIsPremium] = useState(false);
  const [timeLeft, setTimeLeft] = useState(15 * 60); 
  const [showPaywall, setShowPaywall] = useState(false);

  useEffect(() => {
    checkUserStatus();
    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1 && !isPremium) {
          setShowPaywall(true);
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isPremium]);

  async function checkUserStatus() {
    const { data } = await supabase.from('profiles').select('is_premium').single();
    if (data?.is_premium) setIsPremium(true);
  }

  async function handleUnlock() {
    const { error } = await supabase.rpc('buy_video_access', { 
      stream_id: streamId, 
      cost: 500 
    });
    if (error) {
      alert("Error: " + error.message);
    } else {
      setIsPremium(true);
      setShowPaywall(false);
      alert("Premium Access Unlocked!");
    }
  }

  return (
    <div style={{ background: '#000', color: '#fff', padding: '10px', borderRadius: '12px' }}>
      {showPaywall ? (
        <div style={{ textAlign: 'center', padding: '40px' }}>
          <h3>⏳ Free Preview Ended</h3>
          <button onClick={handleUnlock} style={{ padding: '12px 20px', backgroundColor: '#FFD700', borderRadius: '8px' }}>Unlock with Wallet</button>
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          <video src={streamUrl} controls style={{ width: '100%', borderRadius: '8px' }} />
        </div>
      )}
    </div>
  );
}
EOF
