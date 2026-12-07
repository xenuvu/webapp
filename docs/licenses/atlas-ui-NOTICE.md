# Atlas UI components

- The shadcn [Input OTP source](https://github.com/shadcn-ui/ui/blob/e4734c7c1a09272e5fad0713cee2b35979eedad4/apps/v4/registry/new-york-v4/ui/input-otp.tsx) is reproduced verbatim in `worker/ui/input-otp.tsx` under the [MIT license](shadcn.txt). The Worker build resolves the registry's `cn` import locally. Both sign-in pages use its original component with local spacing and color tokens.
- [input-otp](https://github.com/guilhermerodz/input-otp) handles the native field, focus and paste behavior. [Embla Carousel](https://github.com/davidjerleke/embla-carousel) supplies the draggable station track. Both are bundled from npm with the [input-otp](input-otp.txt) and [Embla](embla-carousel.txt) MIT licenses.
- The OTP registry classes are compiled with [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) under the [MIT license](tailwindcss.txt).
- The local class-name helper uses [clsx](clsx.txt) and [tailwind-merge](tailwind-merge.txt), both under MIT.
