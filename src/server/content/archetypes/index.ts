import type { ProductArchetype } from '../../../shared/scene';
import bankTransfer from './bank-transfer.json';
import boardingPass from './boarding-pass.json';
import calendarEvent from './calendar-event.json';
import chatThread from './chat-thread.json';
import fitnessSummary from './fitness-summary.json';
import foodCheckout from './food-checkout.json';
import musicPlayer from './music-player.json';
import profileSettings from './profile-settings.json';
import rideSummary from './ride-summary.json';
import shoppingCart from './shopping-cart.json';
import signupForm from './signup-form.json';
import streamingEpisode from './streaming-episode.json';
import transitDepartures from './transit-departures.json';
import weatherDashboard from './weather-dashboard.json';

export const ARCHETYPES: readonly ProductArchetype[] = [
  foodCheckout as ProductArchetype,
  bankTransfer as ProductArchetype,
  musicPlayer as ProductArchetype,
  shoppingCart as ProductArchetype,
  rideSummary as ProductArchetype,
  streamingEpisode as ProductArchetype,
  fitnessSummary as ProductArchetype,
  boardingPass as ProductArchetype,
  calendarEvent as ProductArchetype,
  weatherDashboard as ProductArchetype,
  chatThread as ProductArchetype,
  profileSettings as ProductArchetype,
  signupForm as ProductArchetype,
  transitDepartures as ProductArchetype,
];
