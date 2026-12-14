import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/Typography';

import OnboardingHeader from '../../components/OnboardingHeader';
import { Button, Chip, ChipRow, FormSection, Notice, Select } from '../../components/ui';
import { CATEGORIES, GENDERS } from '../../config';
import { STATES, citiesInState, findCity } from '../../data/cities';
import { colors, spacing, typography } from '../../theme';
import { useAuth } from '../../store/useAuth';

export default function PersonalScreen({ navigation, route }) {
  const isEditing = route.name.startsWith('Edit');
  const user = useAuth((state) => state.user);
  const saveProfile = useAuth((state) => state.saveProfile);
  const existing = user?.profile || {};

  const [category, setCategory] = useState(existing.category || 'GENERAL');
  const [pwd, setPwd] = useState(Boolean(existing.pwd));
  const [gender, setGender] = useState(existing.gender || null);
  const [domicileState, setDomicileState] = useState(existing.domicileState || null);
  const [cityName, setCityName] = useState(existing.home?.city || null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const cityOptions = useMemo(
    () => citiesInState(domicileState).map((city) => city.name),
    [domicileState]
  );

  /**
   * Changing state clears a city that no longer belongs to it. Leaving a
   * Kolkata selection visible under "Rajasthan" would be the kind of
   * inconsistency that quietly produces distances measured from the wrong
   * place.
   */
  function handleStateChange(nextState) {
    setDomicileState(nextState);
    if (!nextState || !citiesInState(nextState).some((city) => city.name === cityName)) {
      setCityName(null);
    }
  }

  async function handleNext() {
    setError(null);
    if (!domicileState) {
      setError('Pick your home state - it decides your quota for state institutes.');
      return;
    }
    const city = findCity(cityName, domicileState);
    if (!city) {
      setError('Pick your home city so distances can be worked out.');
      return;
    }

    setBusy(true);
    try {
      await saveProfile({
        profile: {
          category,
          pwd,
          ...(gender ? { gender } : {}),
          domicileState,
          home: { city: city.name, lat: city.lat, lon: city.lon },
        },
      });
      if (isEditing) navigation.goBack();
      else if (navigation.getState()?.routeNames?.includes('Preferences')) {
        navigation.navigate('Preferences');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.container}>
      {!isEditing ? (
        <OnboardingHeader
          step={2}
          title="About you"
          subtitle="These decide which seat list you are judged against, and how far each campus is."
        />
      ) : null}

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error ? <Notice tone="danger">{error}</Notice> : null}

        <FormSection icon="people-outline" title="Category" subtitle="Used only to pick the right cutoff list">
          <ChipRow>
            {CATEGORIES.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={category === option.value}
                onPress={() => setCategory(option.value)}
              />
            ))}
          </ChipRow>

          <View style={styles.divider} />

          <ChipRow>
            <Chip
              label="PwD (person with disability)"
              selected={pwd}
              onPress={() => setPwd(!pwd)}
            />
          </ChipRow>

          <Notice tone="info" title="How this is used">
            Your category is only ever used to look up the closing rank for your own seat list -
            the same thing you would do by hand on the JoSAA or MCC site. It is never shown to
            anyone else.
          </Notice>
        </FormSection>

        <FormSection icon="person-outline" title="Gender" subtitle="Optional">
          <ChipRow>
            {GENDERS.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={gender === option.value}
                onPress={() => setGender(gender === option.value ? null : option.value)}
              />
            ))}
          </ChipRow>
          <Text style={styles.note}>
            If you select female, the app weights campus safety more heavily and flags institutes
            with supernumerary seats for women.
          </Text>
        </FormSection>

        <FormSection icon="location-outline" title="Where you live" subtitle="Home-state quota, and distance from home">
          <Select
            label="Home state"
            placeholder="Choose your state"
            value={domicileState}
            options={STATES}
            onChange={handleStateChange}
            searchable
          />

          <Select
            label="Home city"
            placeholder={domicileState ? 'Choose your city' : 'Pick a state first'}
            hint={
              domicileState
                ? 'Distances to every campus are measured from here'
                : 'The city list follows the state you choose'
            }
            value={cityName}
            options={cityOptions}
            onChange={setCityName}
            searchable={cityOptions.length > 8}
            disabled={!domicileState}
          />
        </FormSection>
      </ScrollView>

      <View style={styles.footer}>
        <Button title={isEditing ? 'Save changes' : 'Continue'} onPress={handleNext} loading={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxl },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.lg },
  note: { ...typography.caption, marginTop: spacing.md },
  footer: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
});
