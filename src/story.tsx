import { useState } from "react";
import { Pass } from "./pair-ui";
import { ArrowDownRight, ArrowRight, Check, LockKeyhole } from "lucide-react";
const steps = [
  [
    "Pair at checkout",
    "Bob books a printmaking workshop. His payment and return requests share one booking reference.",
    "Payment paired",
    "Bob",
    "Fieldwork Studio",
  ],
  [
    "Approve the refund",
    "The studio cancels. Bob is offline, but the organizer can send the full amount to his saved destination.",
    "Refund sent",
    "Fieldwork Studio",
    "Bob",
  ],
  [
    "Check the return",
    "Bob reopens his booking and syncs. He can see the refund without sending a wallet address to support.",
    "Refund received",
    "Fieldwork Studio",
    "Bob",
  ],
];
export function Story() {
  const [index, set] = useState(0);
  const [, , status, from, to] = steps[index];
  return (
    <section id="how" className="story">
      <div className="wrap walk">
        <div>
          <h2>
            One booking.
            <br />
            Two requests.
          </h2>
          {steps.map(([name, body], i) => (
            <div key={name} className="beat">
              <button
                aria-expanded={index === i}
                aria-controls={"step" + i}
                onClick={() => set(i)}
              >
                <span>0{i + 1}</span>
                {name}
                {index === i ? <ArrowDownRight /> : <ArrowRight />}
              </button>
              <p hidden={index !== i} id={"step" + i}>
                {body}
              </p>
            </div>
          ))}
        </div>
        <div className="example">
          <Pass title="Landscape printmaking" studio="Fieldwork Studio" label="Example booking">
            <div className={index === 0 ? "flow" : "flow reversed"} key={index}>
              <span className="sr-only">
                {from} to {to}
              </span>
              <span aria-hidden="true">Bob</span>
              <span className="direction" aria-hidden="true">
                <ArrowRight />
              </span>
              <span aria-hidden="true">Fieldwork Studio</span>
            </div>
            <div className="pair-perf receipt" role="status">
              <b>0.005 tBNB</b>
              <span key={status}>
                {index === 0 ? <LockKeyhole /> : <Check />}
                {status}
              </span>
            </div>
          </Pass>
          <button className="advance" onClick={() => set((index + 1) % 3)}>
            {
              ["Next: merchant approval", "Next: buyer sync", "Replay example"][
                index
              ]
            }{" "}
            <ArrowRight />
          </button>
        </div>
      </div>
    </section>
  );
}
export const faq = [
  [
    "Is this real money?",
    "No. The walkthrough is a local simulation with test amounts. The app creates real requests using a testnet wallet, but payments and refunds are paused.",
  ],
  [
    "What stays private?",
    "Your browser encrypts the private details of each request. The organizer sees the shared requests and booking details. The demo uses sample data.",
  ],
  [
    "Can I open the link on another device?",
    "Links currently work on the same computer. Open the guest link in a separate browser profile. Keep that profile and its site data to retain the return request.",
  ],
  [
    "Can the merchant change the destination?",
    "The return request is fixed at checkout. The demo rejects changes and keeps a single refund attempt for each booking.",
  ],
  [
    "Are refunds guaranteed?",
    "The merchant must approve and fund a refund. If a confirmation goes missing, check the original attempt before taking further action.",
  ],
];
