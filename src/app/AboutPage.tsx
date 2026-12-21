import { useEffect, type ReactNode } from 'react';
import { ABOUT_TITLE, HOME_TITLE } from './pages';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-base text-zinc-100">{title}</h2>
      {children}
    </section>
  );
}

const Lead = ({ children }: { children: ReactNode }) => <strong className="font-medium text-zinc-100">{children}</strong>;
const Cite = ({ children }: { children: ReactNode }) => <span className="text-zinc-500">({children})</span>;

const list = 'list-disc space-y-1.5 pl-5 marker:text-zinc-600';

/** What splittype is for and how its lessons work, for someone deciding whether to try it. */
export function AboutPage({ onStart }: { onStart(): void }) {
  useEffect(() => {
    document.title = ABOUT_TITLE;
    // the home title, not the one found on arrival: a direct visit to /about arrives with this page's own
    return () => {
      document.title = HOME_TITLE;
    };
  }, []);
  return (
    <article className="mx-auto max-w-[40rem] space-y-8 text-sm leading-relaxed text-zinc-300 motion-safe:animate-fade-in">
      <header className="space-y-3">
        <h1 className="text-xl text-zinc-100">{ABOUT_TITLE}</h1>
        <p>
          splittype is a typing trainer for split keyboards. It retrains your fingers for the switch from a normal keyboard: every
          finger keeps to its own column, and the pinkies do real work.
        </p>
      </header>

      <Section title="Why I made it">
        <p>
          When I moved to a split board (a Lotus 58), my typing fell apart. My pinkies had never done any work, my hands floated and
          shifted instead of staying anchored on the home row, and I kept hitting the key next to the one I meant. The typing sites I
          knew train speed on a normal keyboard. None of them knew where my keys were or which finger should press them.
        </p>
      </Section>

      <Section title="What's different">
        <ul className={list}>
          <li>
            <Lead>It knows your board.</Lead> It reads your keymap, or you set it up in a minute, then draws your board colored by
            finger.
          </li>
          <li>
            <Lead>It checks technique, not only letters.</Lead> Each wrong key is named: wrong hand, wrong finger, reach miss, or hand
            drift. Capitals should use the Shift on the other hand.
          </li>
          <li>
            <Lead>Pinkies come early.</Lead> Lessons start on the home row with both pinkies, not with the most common letters.
          </li>
          <li>
            <Lead>Accuracy before speed.</Lead> A key counts as learned only once you hit it reliably, then fast.
          </li>
        </ul>
      </Section>

      <Section title="How lessons work">
        <ul className={list}>
          <li>You start on the eight home row keys. New keys unlock a pair at a time, once every key so far is learned.</li>
          <li>A key is learned at 35 wpm and 95% accuracy. Both are adjustable in Settings.</li>
          <li>A wrong key stops you, and you retype the word from its start.</li>
          <li>Each line leans on your weakest key, mixed in with the rest.</li>
          <li>The board on screen fades as you learn: learned keys lose their labels, and the hint appears only if you pause.</li>
          <li>Words you miss come back a few lines later. Two keys you keep mixing up get drilled side by side.</li>
          <li>After the letters: capitals, then your slowest letter combinations.</li>
        </ul>
      </Section>

      <Section title="Why it's built this way">
        <ul className={list}>
          <li>Practicing a mistake rehearses it, so accuracy comes first.</li>
          <li>
            Help that is always there becomes a crutch, so the board fades. <Cite>Salmoni, Schmidt and Walter, 1984</Cite>
          </li>
          <li>
            Mixed practice feels harder but sticks better than repeating one key. <Cite>Shea and Morgan, 1979</Cite>
          </li>
          <li>
            Motor skills settle during sleep, so a short session every day beats a long one now and then. The header tracks a 20 minute
            daily goal. <Cite>Walker et al., 2002</Cite>
          </li>
          <li>Your first line of the day shows what you kept overnight, so it is scored on its own.</li>
          <li>Tired practice builds sloppy habits. Turn on the fatigue warning in Settings and it tells you when to stop.</li>
        </ul>
      </Section>

      <Section title="Typing">
        <p>
          The Typing tab is free practice on every key: endless text with stats every 100 words, a 15, 30 or 60 second test, or a 25,
          50 or 100 word test. Turn on caps, punctuation, numbers or code at the top. Keystrokes here count toward your lessons too.
        </p>
      </Section>

      <Section title="Questions">
        <div className="space-y-3">
          <p>
            <Lead>Which keyboards work?</Lead> Any split board. In Chrome or Edge, Vial and VIA boards are read automatically. Any other
            board: find it by name, or pick its shape and press its keys.
          </p>
          <p>
            <Lead>Does it work in Firefox or Safari?</Lead> Yes. Only reading the board automatically needs Chrome or Edge.
          </p>
          <p>
            <Lead>Will it change my keyboard?</Lead> No. It only ever reads from it.
          </p>
          <p>
            <Lead>Where is my data?</Lead> Your practice data stays in this browser. There is no account, and nothing you type is
            uploaded. The site counts visits with Cloudflare Web Analytics, which sets no cookies. Export your data, or move it to
            another browser, from Settings.
          </p>
          <p>
            <Lead>Can it see my fingers?</Lead> No. It sees which key you pressed, which Shift you held, and when. A wrong finger that
            still hits the right key only shows up as slowness.
          </p>
          <p>
            <Lead>My layout isn't US QWERTY.</Lead> Speed and accuracy still count. Technique labels and key hints turn off, because they
            assume US QWERTY.
          </p>
        </div>
      </Section>

      <button
        type="button"
        onClick={(e) => {
          e.currentTarget.blur();
          onStart();
        }}
        className="rounded border border-amber-400/60 px-4 py-2 text-zinc-100 hover:border-amber-300"
      >
        Start practicing
      </button>
    </article>
  );
}
