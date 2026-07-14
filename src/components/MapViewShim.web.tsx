import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

const MapView = ({ children, style }: any) => {
  return (
    <View style={[styles.container, style]}>
      <View style={styles.card}>
        <MaterialIcons name="map" size={48} color="#ff7941" />
        <Text style={styles.title}>Map Navigation (Mobile Only)</Text>
        <Text style={styles.subtitle}>
          Live GPS tracking, routing, and location broadcast are active on iOS and Android devices.
        </Text>
      </View>
    </View>
  );
};

const Marker = ({ children }: any) => <View>{children}</View>;
const Polyline = () => null;
const PROVIDER_GOOGLE = 'google';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a0d06',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#2a1508',
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3a1e0a',
    maxWidth: 400,
    gap: 12,
  },
  title: {
    color: '#ffd4bd',
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  subtitle: {
    color: '#805032',
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
});

export { Marker, Polyline, PROVIDER_GOOGLE };
export default MapView;
