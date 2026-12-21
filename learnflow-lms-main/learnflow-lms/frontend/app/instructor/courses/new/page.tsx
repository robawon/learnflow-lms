import NewCourseForm from "@/components/lms/NewCourseForm";
import Flash from "@/components/ui/Flash";
import PageHeader from "@/components/ui/PageHeader";

// "New course" page: renders the client form that creates a draft course via POST /api/v1/courses.
export default function NewCoursePage({ searchParams }: { searchParams: { error?: string } }) {
  return (
    <div className="space-y-6 animate-fade-in-up">
      <PageHeader
        title="New course"
        subtitle="Create a draft course first, then add modules, lessons, materials, and assignments."
      />
      <Flash error={searchParams.error} />
      <NewCourseForm />
    </div>
  );
}
