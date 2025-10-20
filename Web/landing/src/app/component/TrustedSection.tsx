import React from "react";

const TrustedSection = () => {
  return (
    <section className="py-12 bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <p className="text-center text-gray-500 mb-8">
          Trusted by institutions and organizations:
        </p>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 items-center justify-items-center">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="grayscale hover:grayscale-0 transition-all">
              <div className="h-12 w-24 bg-gray-200 rounded flex items-center justify-center">
                <span className="text-gray-400 text-xs">LOGO {i}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default TrustedSection;
