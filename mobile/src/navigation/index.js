import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Loading } from '../components/ui';
import { colors, fonts } from '../theme';
import { useAuth } from '../store/useAuth';

import LoginScreen from '../screens/LoginScreen';
import SignupScreen from '../screens/SignupScreen';
import WelcomeScreen from '../screens/WelcomeScreen';

import AcademicsScreen from '../screens/onboarding/AcademicsScreen';
import PersonalScreen from '../screens/onboarding/PersonalScreen';
import PreferencesScreen from '../screens/onboarding/PreferencesScreen';
import PrioritiesScreen from '../screens/onboarding/PrioritiesScreen';

import ResultsScreen from '../screens/ResultsScreen';
import ExploreScreen from '../screens/ExploreScreen';
import ShortlistScreen from '../screens/ShortlistScreen';
import ProfileScreen from '../screens/ProfileScreen';
import CollegeDetailScreen from '../screens/CollegeDetailScreen';
import CompareScreen from '../screens/CompareScreen';
import RemindersScreen from '../screens/RemindersScreen';

const Stack = createNativeStackNavigator();
const Tabs = createBottomTabNavigator();

const screenOptions = {
  headerStyle: { backgroundColor: colors.background },
  headerShadowVisible: false,
  headerTitleStyle: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
  headerTintColor: colors.text,
  contentStyle: { backgroundColor: colors.background },
};

function AuthStack() {
  return (
    <Stack.Navigator screenOptions={{ ...screenOptions, headerShown: false }}>
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Login" component={LoginScreen} options={{ headerShown: true, title: 'Sign in' }} />
      <Stack.Screen name="Signup" component={SignupScreen} options={{ headerShown: true, title: 'Create account' }} />
    </Stack.Navigator>
  );
}

/**
 * Onboarding is its own stack so a half-finished profile cannot reach the
 * results screen - the recommender needs a category and a home location before
 * it can say anything useful. A rank is optional: many courses admit on class 12
 * marks.
 *
 * No native header here: each screen renders its own OnboardingHeader
 * (progress bar + title), which also owns the top safe-area inset. A native
 * header on top of that would just repeat the title a second time.
 */
function OnboardingStack() {
  return (
    <Stack.Navigator screenOptions={{ ...screenOptions, headerShown: false }}>
      <Stack.Screen name="Academics" component={AcademicsScreen} />
      <Stack.Screen name="Personal" component={PersonalScreen} />
      <Stack.Screen name="Preferences" component={PreferencesScreen} />
      <Stack.Screen name="Priorities" component={PrioritiesScreen} />
    </Stack.Navigator>
  );
}

function MainTabs() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        ...screenOptions,
        // The tab's name is the screen's title, so it is set like one.
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 24, letterSpacing: -0.4, color: colors.text },
        headerTitleAlign: 'left',
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 60 + bottom,
          paddingTop: 4,
        },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 12 },
        // Outline when idle, solid when selected. Colour alone is a weak
        // signal for which tab you are on - it fails in bright sunlight, on a
        // washed-out screen, and for anyone with a colour vision deficiency.
        // Filling the shape carries the same information without relying on
        // hue, which is why every platform's own tab bar does it.
        tabBarIcon: ({ focused, color, size }) => {
          const icons = {
            Recommend: 'list',
            Explore: 'search',
            Shortlist: 'bookmark',
            Profile: 'person',
          };
          const base = icons[route.name] || 'ellipse';
          return (
            <Ionicons
              name={focused ? base : `${base}-outline`}
              size={size}
              color={color}
            />
          );
        },
      })}
    >
      <Tabs.Screen name="Recommend" component={ResultsScreen} options={{ title: 'For you' }} />
      <Tabs.Screen name="Explore" component={ExploreScreen} options={{ title: 'Explore' }} />
      <Tabs.Screen name="Shortlist" component={ShortlistScreen} options={{ title: 'Shortlist' }} />
      <Tabs.Screen name="Profile" component={ProfileScreen} options={{ title: 'Profile' }} />
    </Tabs.Navigator>
  );
}

function AppStack() {
  return (
    <Stack.Navigator screenOptions={screenOptions}>
      <Stack.Screen name="Tabs" component={MainTabs} options={{ headerShown: false }} />
      <Stack.Screen name="CollegeDetail" component={CollegeDetailScreen} options={{ title: 'College' }} />
      <Stack.Screen name="Compare" component={CompareScreen} options={{ title: 'Compare' }} />
      <Stack.Screen name="Reminders" component={RemindersScreen} options={{ title: 'Counselling dates' }} />
      <Stack.Screen
        name="EditPriorities"
        component={PrioritiesScreen}
        options={{ title: 'What matters most' }}
      />
      <Stack.Screen name="EditAcademics" component={AcademicsScreen} options={{ title: 'Marks and ranks' }} />
      <Stack.Screen name="EditPersonal" component={PersonalScreen} options={{ title: 'About you' }} />
      <Stack.Screen name="EditPreferences" component={PreferencesScreen} options={{ title: 'What you want' }} />
    </Stack.Navigator>
  );
}

export default function RootNavigator() {
  const status = useAuth((state) => state.status);
  const onboardingComplete = useAuth((state) => state.user?.onboardingComplete);

  if (status === 'loading') return <Loading label="Opening FindYourCollege" />;

  return (
    <NavigationContainer>
      {status !== 'signedIn' ? (
        <AuthStack />
      ) : onboardingComplete ? (
        <AppStack />
      ) : (
        <OnboardingStack />
      )}
    </NavigationContainer>
  );
}
