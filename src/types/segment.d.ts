declare module 'segment' {
  interface Segment {
    useDefault(): void;
    doSeg(text: string): string[];
  }

  const Segment: new () => Segment;
  export default Segment;
}
