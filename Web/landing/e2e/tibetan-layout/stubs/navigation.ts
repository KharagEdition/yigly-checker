export const useRouter = () => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} });
export const usePathname = () => "/writing";
export const useSearchParams = () => new URLSearchParams(location.search);
