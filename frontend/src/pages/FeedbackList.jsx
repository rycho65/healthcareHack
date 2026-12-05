import { useState } from 'react';
import Page from '../components/Page.jsx';
import Header from '../components/Headers.jsx';
import Modal from '../components/Modal.jsx';
import { FEEDBACK } from '../data/mock.js';
import { getDoctor } from '../lib/referral.js';

// What patients sent back after their visits.
export default function FeedbackList() {
  const [selected, setSelected] = useState(null);

  return (
    <Page header={<Header />}>
      <main className="flex w-full flex-col items-center px-6 pt-3 pb-6 text-center md:px-12">
        <h1 className="wide mb-4 text-h1 leading-[1.1] font-book">Feedback</h1>
        <ul className="sheet w-full max-w-[860px]">
          {FEEDBACK.map((f) => (
            <li key={f.id} className="border-t border-line-soft first:border-t-0">
              <button type="button" onClick={() => setSelected(f)} className="flex w-full items-center gap-4 px-6 py-3 text-left text-ink hover:bg-[#f5f7fa]">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{f.patient} on {getDoctor(f.doctorId).name}</span>
                  <span className="label block truncate">{f.comment}</span>
                </span>
                <span className="font-semibold whitespace-nowrap">{f.rating} of 5</span>
              </button>
            </li>
          ))}
        </ul>
      </main>

      {selected && (
        <Modal title={selected.patient} onClose={() => setSelected(null)}>
          <div className="label mt-4">
            Visit with {getDoctor(selected.doctorId).name}, {selected.date}. Rated {selected.rating} of 5.
          </div>
          <p className="mt-3 text-lead">{selected.comment}</p>
        </Modal>
      )}
    </Page>
  );
}
