// One outline icon family, 1.8 stroke, used everywhere.
type P = { size?: number };
const base = (size = 20) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const });

export const Mic = ({ size }: P) => (<svg {...base(size)}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>);
export const Keypad = ({ size }: P) => (<svg {...base(size)}><circle cx="6" cy="6" r="1.2" /><circle cx="12" cy="6" r="1.2" /><circle cx="18" cy="6" r="1.2" /><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /><circle cx="12" cy="18" r="1.2" /></svg>);
export const Chat = ({ size }: P) => (<svg {...base(size)}><path d="M4 19l1.5-4A7.5 7.5 0 1 1 9 18.5z" /></svg>);
export const Phone = ({ size }: P) => (<svg {...base(size)}><path d="M5 4h3l2 5-2 1.5a11 11 0 0 0 5.5 5.5L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>);
export const Train = ({ size }: P) => (<svg {...base(size)}><rect x="5" y="3" width="14" height="13" rx="3" /><path d="M5 10h14M9 20l-2 1M15 20l2 1M9 13.5h.01M15 13.5h.01" /></svg>);
export const Speaker = ({ size }: P) => (<svg {...base(size)}><path d="M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6" /></svg>);
export const SpeakerOff = ({ size }: P) => (<svg {...base(size)}><path d="M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4" /></svg>);
export const Send = ({ size }: P) => (<svg {...base(size)}><path d="M4 12l16-8-6 16-2-6z" /></svg>);
export const Play = ({ size }: P) => (<svg {...base(size)}><path d="M7 5l12 7-12 7z" /></svg>);
export const Reset = ({ size }: P) => (<svg {...base(size)}><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4" /></svg>);
