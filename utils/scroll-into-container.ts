interface RevealInput {
  // getBoundingClientRect().top of the element and of its scroll container.
  elementTop: number;
  containerTop: number;
  scrollTop: number;
  // Gap kept between the container's top and the element's top.
  offset: number;
}

// The container scrollTop that puts the element `offset` px below the
// container's top edge. Never negative.
export const getRevealScrollTop = ({
  elementTop,
  containerTop,
  scrollTop,
  offset,
}: RevealInput): number =>
  Math.max(0, scrollTop + (elementTop - containerTop) - offset);
