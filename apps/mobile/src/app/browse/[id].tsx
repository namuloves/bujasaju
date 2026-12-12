import { useLocalSearchParams, useRouter } from 'expo-router';
import { PersonDetailsScreen } from '../../components/person-details-screen';

export default function BrowsePersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  function returnToBrowse() {
    if (router.canGoBack()) router.back();
    else router.replace('/browse');
  }

  return <PersonDetailsScreen key={id} id={id} backLabel="둘러보기" onBack={returnToBrowse} />;
}
