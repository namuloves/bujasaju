import { useLocalSearchParams, useRouter } from 'expo-router';
import { PersonDetailsScreen } from '../../../components/person-details-screen';
import { useDailyBirthday } from '../../../lib/daily-birthday';

export default function TodayPersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state } = useDailyBirthday();
  const daily = state.status === 'ready' ? state.response : null;
  const person = daily?.person;
  const initialProfile = daily && person && person.id === id ? { date: daily.date, person } : undefined;

  return <PersonDetailsScreen key={id} id={id} backLabel="오늘" onBack={() => router.dismissTo('/')} initialProfile={initialProfile} />;
}
