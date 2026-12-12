export const metadata = { title: "Privacy | RU ParkSmart" };

export default function Privacy() {
  return (
    <article className="profile-prose space-y-6">
      <h1 className="text-[27px] font-extrabold leading-tight">How ParkSmart handles your data</h1>

      <section>
        <h2>Your profile</h2>
        <p>
          Your profile is your permit type, drive time, the ZIP code you drive from (if you add it) and class schedule (rooms, days and times). Where it&apos;s kept depends on whether you sign in:
        </p>
        <ul>
          <li>
            <strong>Not signed in:</strong> it stays in this browser only until you close ParkSmart, and our server doesn&apos;t keep it. It&apos;s sent
            along when the app needs it to plan a trip.
          </li>
          <li>
            <strong>Signed in with Google:</strong> it&apos;s saved to your account so it&apos;s there next time, on any device. It&apos;s stored under
            the same scrambled ID as your pilot records. We don&apos;t store your Google name or email; the app shows them on the Profile screen from
            your sign-in on this device.
          </li>
        </ul>
      </section>

      <section>
        <h2>Your town and traffic</h2>
        <p>
          Adding the town you drive from is optional, and we keep only its ZIP code. To check traffic, our server sends TomTom, a traffic service, the
          center point of that ZIP code and a campus. TomTom isn&apos;t told who is asking, and the ZIP code isn&apos;t added to the pilot records
          below. Remove it any time on the Profile screen. Town list:{" "}
          <a className="link" href="https://www.geonames.org">
            GeoNames
          </a>
          .
        </p>
      </section>

      <section>
        <h2>What the pilot records</h2>
        <ul>
          <li>Your lot reports: which lot, crowded or open, and when.</li>
          <li>
            Your trips: each time you tap &ldquo;I&apos;m going to Lot X&rdquo;, the lot, your planned park time and the status the app predicted. This
            happens whether or not you turn on check-ins.
          </li>
          <li>Your check-in answers: found a spot easily, had to circle, or lot was full.</li>
          <li>
            Anonymous usage: which days you opened the app (to count how many people use it and come back), which lot you chose, how long choosing took, whether you took a park-and-ride suggestion, and a 1 to 5
            rating.
          </li>
          <li>All of it is tied to a random, scrambled ID, never to a name, email, student ID, license plate or address. Signing in keeps the same ID.</li>
          <li>These records are kept until the pilot data is deleted (see below).</li>
        </ul>
      </section>

      <section>
        <h2>Trip check-ins</h2>
        <p>
          If you turn on check-ins, your trip also stores a notification address for this browser, so the server can ask you &ldquo;Did you find a
          spot?&rdquo; The address is deleted once the question is sent or the trip ends, within 12 hours of your park time. If the push service is
          briefly unavailable, the address is kept for up to an hour while the app retries. If you choose &ldquo;No thanks&rdquo;, no notification
          address is stored, but the trip itself still is (see above). Your answer is stored with the same anonymous ID as your reports.
        </p>
      </section>

      <section>
        <h2>What ParkSmart never does</h2>
        <ul>
          <li>Track your location. The app never asks your phone where you are.</li>
          <li>Keep your schedule screenshot. Gemini reads it once, then it&apos;s discarded.</li>
          <li>Let the AI decide where you may park. Those answers come from the official Rutgers permit rules.</li>
          <li>Promise an open space, or override Rutgers parking policy.</li>
        </ul>
      </section>

      <section>
        <h2>Your choices</h2>
        <p>
          Go to{" "}
          <a className="link" href="/onboarding">
            Profile
          </a>{" "}
          and choose &ldquo;Erase my data&rdquo; to clear your profile, anonymous ID and check-in settings from this phone. If you&apos;re signed in, it
          also deletes the profile saved to your account and signs you out. Signing out removes your profile from this phone but keeps it in your
          account. Pilot records are deleted once the overall results are compiled.
        </p>
      </section>
    </article>
  );
}
