import React, { useEffect, useState } from 'react';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { createClient } from '@supabase/supabase-js';

// Connection keys for MBgramme
const supabaseUrl = 'https://kdxpjgixljxgtgvarilx.supabase.co';
const supabaseKey = 'eTnsgp77sHpginzDRjAk7Va1iRJFLfd+qnoYz53IZuJWVFJW1lAZA5KdkHEWbdpYyHUYN3IIiJib3REWw1PzDQ==';
const supabase = createClient(supabaseUrl, supabaseKey);

export default function MapDashboard() {
  const [locations, setLocations] = useState([]);

  useEffect(() => {
    // 1. Fetch initial points from your database
    const fetchPoints = async () => {
      const { data } = await supabase
        .from('mb_user_tracker')
        .select('*')
        .order('created_at', { ascending: true });
      if (data) setLocations(data);
    };

    fetchPoints();

    // 2. Real-time Subscription - New points appear instantly!
    const subscription = supabase
      .channel('live_tracking')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mb_user_tracker' }, 
      (payload) => {
        setLocations((prev) => [...prev, payload.new]);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(subscription);
    };
  }, []);

  return (
    <MapView
      style={{ flex: 1 }}
      initialRegion={{
        latitude: -3.3822, // Centers on Bujumbura
        longitude: 29.3644,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      }}
    >
      {/* 3. Draw markers for every 100-meter update */}
      {locations.map((loc, index) => (
        <Marker
          key={index}
          coordinate={{ latitude: loc.lat, longitude: loc.lng }}
          title={`Movement at ${new Date(loc.created_at).toLocaleTimeString()}`}
        />
      ))}

      {/* 4. Draw the path line */}
      <Polyline
        coordinates={locations.map(l => ({ latitude: l.lat, longitude: l.lng }))}
        strokeColor="#000" 
        strokeWidth={3}
      />
    </MapView>
  );
            }
      
