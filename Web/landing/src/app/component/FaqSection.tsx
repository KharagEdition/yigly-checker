const FaqSection = () => {
  return (
    <section className="py-16 md:py-24">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
            Frequently Asked Questions
          </h2>
          <p className="text-lg text-gray-600">
            Have questions? We&apos;ve got answers.
          </p>
        </div>

        <div className="space-y-6">
          {[
            {
              question: "How accurate is Yigly Checker's grammar checker?",
              answer:
                "Yigly Checker's grammar checking is highly accurate, built on extensive linguistic research and machine learning models trained specifically on Tibetan language texts. Our accuracy rates exceed 95% for common grammatical errors.",
            },
            {
              question: "Which Tibetan dialects does Yigly Checker support?",
              answer:
                "Yigly Checker currently supports Central Tibetan (Ü-Tsang), Amdo Tibetan, and Kham Tibetan dialects. We're constantly expanding our dialect support based on user feedback.",
            },
            {
              question: "Can I use Yigly Checker offline?",
              answer:
                "Premium and Enterprise users can download our desktop application which includes offline functionality for basic grammar and spell checking. Full features require an internet connection.",
            },
            {
              question:
                "Is there a special discount for students and educators?",
              answer:
                "Yes! We offer a 50% discount for verified students and educators. Contact our support team with your academic credentials to apply for the discount.",
            },
            {
              question:
                "How does Yigly Checker handle specialized terminology?",
              answer:
                "Premium and Enterprise users can create custom dictionaries to include specialized terminology relevant to their field, such as medical, legal, or technical terms in Tibetan.",
            },
          ].map((faq, index) => (
            <div key={index} className="bg-white rounded-lg shadow-md p-6">
              <h3 className="text-xl font-semibold text-gray-900 mb-2">
                {faq.question}
              </h3>
              <p className="text-gray-600">{faq.answer}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
export default FaqSection;
