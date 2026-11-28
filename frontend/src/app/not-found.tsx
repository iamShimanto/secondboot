import Link from "next/link";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="container" style={{ paddingTop: 48, paddingBottom: 48, textAlign: "center" }}>
      <h1>Page not found</h1>
      <p>
        The page you are looking for may have been removed, or the link is
        incorrect.
      </p>
      <Link href="/">
        <Button>Back to home</Button>
      </Link>
    </div>
  );
}
